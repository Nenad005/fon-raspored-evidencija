import { z } from "zod";
import { Prisma, prisma } from "./prisma";
import { academicYear, instant, validDate } from "./dates.ts";
import { fail } from "./http.ts";
import { attachClassMembers } from "./class-queries";

export const classFields = z.object({
  subjectId: z.number().int().positive(),
  groups: z.array(z.string().trim().min(1).max(10)).min(1).max(65),
  kind: z.enum(["P", "V"]),
  date: z.string().refine(validDate),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  room: z.string().trim().min(1).max(100),
});

export function saveClass(fields: z.infer<typeof classFields>, id?: number) {
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const start = instant(fields.date, fields.start), end = instant(fields.date, fields.end);
    const groups = [...new Set(fields.groups)];
    if (start <= now || end <= start) return fail(400, "Unesi budući termin sa ispravnim vremenom početka i kraja.");
    if (!await tx.subject.findUnique({ where: { id: fields.subjectId } }) ||
      await tx.studyGroup.count({ where: { code: { in: groups } } }) !== groups.length) {
      return fail(400, "Izaberi postojeći predmet i grupe.");
    }
    if (await tx.nonTeachingDay.findUnique({ where: { date: fields.date } })) {
      return fail(409, "Datum je označen kao nenastavni dan.");
    }
    if (id !== undefined) {
      const previous = await tx.classSession.findUnique({ where: { id } });
      if (!previous) return fail(404, "Čas nije pronađen.");
      if (previous.start_at <= BigInt(now) || previous.cancelled) return fail(409, "Mogu se menjati samo aktivni budući časovi.");
    }
    const conflict = await tx.classSession.findFirst({ where: {
      id: { not: id ?? 0 }, cancelled: 0, start_at: { lt: BigInt(end) }, end_at: { gt: BigInt(start) },
      groups: { some: { group_code: { in: groups } } },
    } });
    if (conflict) return fail(409, "Termin se preklapa sa rasporedom neke od grupa.");
    if (id !== undefined) {
      await tx.classGroup.deleteMany({ where: { class_id: id } });
      await tx.attendance.deleteMany({ where: { class_id: id } });
    }
    const data = {
      subject_id: fields.subjectId, academic_year: academicYear(fields.date), kind: fields.kind,
      date: fields.date, start_at: BigInt(start), end_at: BigInt(end), room: fields.room,
      groups: { create: groups.map((group_code) => ({ group_code })) },
    };
    const session = id === undefined
      ? await tx.classSession.create({ data })
      : await tx.classSession.update({ where: { id }, data });
    await attachClassMembers(tx, Prisma.sql`class_id = ${session.id}`, now);
    return { id: session.id };
  });
}
