import { z } from "zod";
import { Prisma, prisma, type Transaction } from "./prisma";
import { dates, instant, validDate } from "./dates";
import { fail, type User } from "./http";
import { organizationContext, requireSubject } from "./permissions";
import { attachClassMembers } from "./class-queries";
import { requireSubjectGroups } from "./subject-groups";

export const slotFields = organizationContext.extend({
  id: z.number().int().positive().optional(),
  kind: z.enum(["P", "V"]),
  weekday: z.number().int().min(1).max(7),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  duration: z.number().int().min(90).max(120),
  teacherId: z.number().int().positive(),
  groups: z.array(z.string().trim().min(1).max(10)).min(1).max(65),
  room: z.string().trim().min(1).max(100),
  from: z.string().refine(validDate),
  to: z.string().refine(validDate),
  confirmConflicts: z.boolean().default(false),
});

async function removeFuture(tx: Transaction, slotId: number, now: bigint) {
  const where = { weekly_slot_id: slotId, start_at: { gt: now } };
  if (await tx.classSession.findFirst({ where: {
    ...where, attendance: { some: { OR: [{ status: { not: null } }, { changes: { some: {} } }] } },
  } })) return fail(409, "Budući termin već ima evidenciju. Izmena nije izvršena.");
  await tx.attendanceQr.deleteMany({ where: { session: where } });
  await tx.attendance.deleteMany({ where: { session: where } });
  await tx.classGroup.deleteMany({ where: { session: where } });
  await tx.classSession.deleteMany({ where });
}

export async function saveSlot(user: User, fields: z.infer<typeof slotFields>) {
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, fields.subjectId, fields.academicYear, true);
    const now = BigInt(Date.now());
    const subject = await tx.subject.findUnique({ where: { id: fields.subjectId } });
    if (!subject) return fail(404, "Predmet nije pronađen.");
    const year = Number(fields.academicYear.slice(0, 4));
    if (fields.from > fields.to || fields.from < `${year}-09-01` || fields.to >= `${year + 1}-09-01`) {
      return fail(400, "Period mora pripadati izabranoj školskoj godini.");
    }
    const period = await tx.teachingPeriod.findUnique({
      where: { academic_year_semester: { academic_year: fields.academicYear, semester: subject.semester } },
    });
    if (period && (fields.from < period.date_from || fields.to > period.date_to)) {
      return fail(400, "Termin mora biti u nastavnom periodu semestra predmeta.");
    }
    const teacher = await tx.teachingAssignment.findUnique({
      where: { user_id_subject_id_academic_year: {
        user_id: fields.teacherId, subject_id: fields.subjectId, academic_year: fields.academicYear,
      } }, include: { user: true },
    });
    if (!teacher || teacher.user.role !== "moderator") return fail(400, "Izaberi člana nastavnog tima za ovu godinu.");
    const groups = [...new Set(fields.groups)];
    await requireSubjectGroups(tx, fields.subjectId, fields.academicYear, fields.kind, groups);
    if (fields.id) {
      const previous = await tx.weeklySlot.findUnique({ where: { id: fields.id } });
      if (!previous || previous.subject_id !== fields.subjectId || previous.academic_year !== fields.academicYear || !previous.active) {
        return fail(404, "Termin nije pronađen u izabranom predmetu i godini.");
      }
    }
    const holidays = new Set((await tx.nonTeachingDay.findMany({
      where: { date: { gte: fields.from, lte: fields.to } },
    })).map((day) => day.date));
    const occurrences = dates(fields.from, fields.to).filter((date) =>
      ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1 === fields.weekday && !holidays.has(date))
      .map((date) => {
        const start = instant(date, fields.start);
        return { date, start, end: start + fields.duration * 60_000 };
      }).filter((item) => BigInt(item.start) > now);
    if (!occurrences.length) return fail(409, "Izabrani period nema budućih nastavnih termina. Istorijski časovi se ne menjaju.");
    if (occurrences.some((item) => item.end > instant(item.date, "23:59"))) return fail(400, "Čas mora završiti istog dana.");
    const collisions = await tx.classSession.findMany({ where: {
      date: { in: occurrences.map((item) => item.date) }, cancelled: 0,
      ...(fields.id ? { OR: [{ weekly_slot_id: null }, { weekly_slot_id: { not: fields.id } }] } : {}),
    }, include: { groups: true } });
    const warnings = new Set<string>();
    for (const occurrence of occurrences) for (const other of collisions) {
      if (other.date !== occurrence.date || Number(other.start_at) >= occurrence.end || Number(other.end_at) <= occurrence.start) continue;
      if (other.groups.some((group) => groups.includes(group.group_code))) warnings.add(`Preklapanje grupe: ${other.date}.`);
      if (other.teacher_id === fields.teacherId) warnings.add(`Preklapanje nastavnika: ${other.date}.`);
      if (other.room.trim().toLocaleLowerCase("sr") === fields.room.toLocaleLowerCase("sr")) warnings.add(`Preklapanje prostorije: ${other.date}.`);
    }
    if (warnings.size && !fields.confirmConflicts) return { saved: false, warnings: [...warnings] };
    if (fields.id) {
      await removeFuture(tx, fields.id, now);
      await tx.weeklySlotGroup.deleteMany({ where: { slot_id: fields.id } });
    }
    const data = {
      subject_id: fields.subjectId, academic_year: fields.academicYear, kind: fields.kind,
      weekday: fields.weekday, start_time: fields.start, duration: fields.duration,
      teacher_id: fields.teacherId, room: fields.room, date_from: fields.from, date_to: fields.to,
      groups: { create: groups.map((group_code) => ({ group_code })) },
    };
    const slot = fields.id
      ? await tx.weeklySlot.update({ where: { id: fields.id }, data })
      : await tx.weeklySlot.create({ data });
    for (const item of occurrences) {
      const session = await tx.classSession.create({ data: {
        subject_id: fields.subjectId, academic_year: fields.academicYear, kind: fields.kind,
        date: item.date, start_at: BigInt(item.start), end_at: BigInt(item.end),
        room: fields.room, teacher_id: fields.teacherId, weekly_slot_id: slot.id,
        groups: { create: groups.map((group_code) => ({ group_code })) },
      } });
      await attachClassMembers(tx, Prisma.sql`class_id = ${session.id}`, Number(now));
    }
    return { saved: true, id: slot.id, warnings: [...warnings], instances: occurrences.length };
  });
}

export async function deleteSlot(user: User, context: { subjectId: number; academicYear: string; id: number }) {
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, context.subjectId, context.academicYear, true);
    const slot = await tx.weeklySlot.findUnique({ where: { id: context.id } });
    if (!slot || slot.subject_id !== context.subjectId || slot.academic_year !== context.academicYear) {
      return fail(404, "Termin nije pronađen u izabranom predmetu i godini.");
    }
    await removeFuture(tx, slot.id, BigInt(Date.now()));
    await tx.weeklySlot.update({ where: { id: slot.id }, data: { active: 0 } });
    return { ok: true };
  });
}
