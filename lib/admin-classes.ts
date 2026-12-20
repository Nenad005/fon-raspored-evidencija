import { z } from "zod";
import { Prisma, prisma } from "./prisma";
import { academicYear, instant, validDate } from "./dates.ts";
import { fail, type User } from "./http.ts";
import { requireSubject } from "./permissions";
import { attachClassMembers } from "./class-queries";
import { requireSubjectGroups } from "./subject-groups";

export const classFields = z.object({
  subjectId: z.number().int().positive(),
  groups: z.array(z.string().trim().min(1).max(10)).min(1).max(65),
  kind: z.enum(["P", "V"]),
  date: z.string().refine(validDate),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  room: z.string().trim().min(1).max(100),
  teacherId: z.number().int().positive().nullable().optional(),
});

export function saveClass(fields: z.infer<typeof classFields>, user: User, id?: number) {
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const start = instant(fields.date, fields.start), end = instant(fields.date, fields.end);
    const groups = [...new Set(fields.groups)];
    let teacherId = fields.teacherId;
    const year = academicYear(fields.date);
    await requireSubject(tx, user, fields.subjectId, year, true);
    if (start <= now || end <= start) return fail(400, "Unesi budući termin sa ispravnim vremenom početka i kraja.");
    if (end - start < 90 * 60_000 || end - start > 120 * 60_000) {
      return fail(400, "P i V imaju po dva nastavna časa. Ukupno trajanje sa pauzom mora biti 90–120 minuta.");
    }
    if (!await tx.subject.findUnique({ where: { id: fields.subjectId } }) ||
      await tx.studyGroup.count({ where: { code: { in: groups } } }) !== groups.length) {
      return fail(400, "Izaberi postojeći predmet i grupe.");
    }
    await requireSubjectGroups(tx, fields.subjectId, year, fields.kind, groups);
    if (await tx.nonTeachingDay.findUnique({ where: { date: fields.date } })) {
      return fail(409, "Datum je označen kao nenastavni dan.");
    }
    if (id !== undefined) {
      const previous = await tx.classSession.findUnique({ where: { id } });
      if (!previous) return fail(404, "Čas nije pronađen.");
      await requireSubject(tx, user, previous.subject_id, previous.academic_year, true);
      if (previous.start_at <= BigInt(now) || previous.cancelled) return fail(409, "Mogu se menjati samo aktivni budući časovi.");
      if (teacherId === undefined) teacherId = previous.teacher_id;
      if (await tx.attendance.findFirst({ where: { class_id: id, OR: [{ status: { not: null } }, { changes: { some: {} } }] } })) {
        return fail(409, "Čas već ima evidenciju. Izmena termina nije izvršena.");
      }
    }
    const conflict = await tx.classSession.findFirst({ where: {
      id: { not: id ?? 0 }, cancelled: 0, start_at: { lt: BigInt(end) }, end_at: { gt: BigInt(start) },
      OR: [
        { groups: { some: { group_code: { in: groups } } } },
        { room: fields.room },
        ...(teacherId ? [{ teacher_id: teacherId }] : []),
      ],
    } });
    if (conflict) return fail(409, "Termin se preklapa za grupu, nastavnika ili prostoriju.");
    if (teacherId && !await tx.teachingAssignment.findUnique({
      where: { user_id_subject_id_academic_year: { user_id: teacherId, subject_id: fields.subjectId, academic_year: year } },
    })) return fail(400, "Nastavnik nije član tima za izabrani predmet i godinu.");
    if (id !== undefined) {
      await tx.classGroup.deleteMany({ where: { class_id: id } });
      await tx.attendance.deleteMany({ where: { class_id: id } });
    }
    const data = {
      subject_id: fields.subjectId, academic_year: academicYear(fields.date), kind: fields.kind,
      date: fields.date, start_at: BigInt(start), end_at: BigInt(end), room: fields.room,
      teacher_id: teacherId,
      groups: { create: groups.map((group_code) => ({ group_code })) },
    };
    const session = id === undefined
      ? await tx.classSession.create({ data })
      : await tx.classSession.update({ where: { id }, data });
    await attachClassMembers(tx, Prisma.sql`class_id = ${session.id}`, now);
    return { id: session.id };
  });
}
