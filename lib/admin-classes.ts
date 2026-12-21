import { z } from "zod";
import { Prisma, prisma } from "./prisma";
import { academicYear, instant, validDate } from "./dates.ts";
import { fail, type User } from "./http.ts";
import { requireSubject } from "./permissions";
import { attachClassMembers } from "./class-queries";
import { requireSubjectGroups } from "./subject-groups";
import { classConflicts } from "./class-conflicts";

export const classFields = z.object({
  subjectId: z.number().int().positive(),
  groups: z.array(z.string().trim().min(1).max(10)).min(1).max(65),
  kind: z.enum(["P", "V"]),
  date: z.string().refine(validDate),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  room: z.string().trim().min(1).max(100),
});

export function saveClass(
  fields: z.infer<typeof classFields>,
  user: User,
  id?: number,
) {
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const start = instant(fields.date, fields.start),
      end = instant(fields.date, fields.end);
    const groups = [...new Set(fields.groups)];
    const year = academicYear(fields.date);
    await requireSubject(tx, user, fields.subjectId, year, true);
    if (start <= now || end <= start)
      return fail(
        400,
        "Unesi budući termin sa ispravnim vremenom početka i kraja.",
      );
    if (end - start < 90 * 60_000 || end - start > 120 * 60_000) {
      return fail(
        400,
        "P i V imaju po dva nastavna časa. Ukupno trajanje sa pauzom mora biti 90–120 minuta.",
      );
    }
    // Also rejects an unknown subject and groups that are not listed for this subject and type.
    await requireSubjectGroups(tx, fields.subjectId, year, fields.kind, groups);
    if (await tx.nonTeachingDay.findUnique({ where: { date: fields.date } })) {
      return fail(409, "Datum je označen kao nenastavni dan.");
    }
    if (id !== undefined) {
      const previous = await tx.classSession.findUnique({ where: { id } });
      if (!previous) return fail(404, "Čas nije pronađen.");
      await requireSubject(
        tx,
        user,
        previous.subject_id,
        previous.academic_year,
        true,
      );
      if (previous.start_at <= BigInt(now) || previous.cancelled)
        return fail(409, "Mogu se menjati samo aktivni budući časovi.");
      if (
        await tx.attendance.findFirst({
          where: {
            class_id: id,
            OR: [{ status: { not: null } }, { changes: { some: {} } }],
          },
        })
      ) {
        return fail(
          409,
          "Čas već ima evidenciju. Izmena termina nije izvršena.",
        );
      }
    }
    const conflicts = await classConflicts(
      tx,
      [{ start, end }],
      groups,
      fields.room,
      { classId: id },
    );
    if (conflicts.length)
      return fail(409, "Termin se preklapa za grupu ili prostoriju.");
    if (id !== undefined) {
      await tx.classGroup.deleteMany({ where: { class_id: id } });
      await tx.attendance.deleteMany({ where: { class_id: id } });
    }
    const data = {
      subject_id: fields.subjectId,
      academic_year: year,
      kind: fields.kind,
      date: fields.date,
      start_at: BigInt(start),
      end_at: BigInt(end),
      room: fields.room,
      groups: { create: groups.map((group_code) => ({ group_code })) },
    };
    const session =
      id === undefined
        ? await tx.classSession.create({ data })
        : await tx.classSession.update({ where: { id }, data });
    await attachClassMembers(tx, Prisma.sql`class_id = ${session.id}`);
    return { id: session.id };
  });
}
