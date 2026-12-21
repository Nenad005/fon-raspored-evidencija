import { z } from "zod";
import { Prisma, prisma } from "../../../../../../lib/prisma";
import {
  api,
  body,
  fail,
  type IdContext,
  requireUser,
  routeId,
} from "../../../../../../lib/http";
import { attachClassMembers } from "../../../../../../lib/class-queries";
import { academicYear, localDate } from "../../../../../../lib/dates";
import { schoolYear } from "../../../../../../lib/permissions";

export const PATCH = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  const id = await routeId(context);
  const { group, academicYear: selectedYear } = await body(
    request,
    z.object({
      group: z.string().min(1).max(10),
      academicYear: schoolYear.optional(),
    }),
  );
  const year = selectedYear ?? academicYear(localDate());
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const student = await tx.user.findFirst({
      where: { id, role: "student" },
      select: { program: true },
    });
    if (!student) return fail(404, "Student nije pronađen.");
    const next = await tx.studyGroup.findUnique({ where: { code: group } });
    if (!next) return fail(404, "Grupa ne postoji.");
    if (student.program && student.program !== next.program)
      return fail(409, "Nova grupa mora biti sa istog smera.");

    const offered = await tx.classSession.findMany({
      where: {
        academic_year: year,
        cancelled: 0,
        groups: { some: { group_code: group } },
        subject: {
          enrollments: { some: { student_id: id, academic_year: year } },
        },
      },
      select: { subject_id: true, kind: true },
      distinct: ["subject_id", "kind"],
    });
    if (!offered.length)
      return fail(
        409,
        "Izabrana grupa nema termine za predmete ovog studenta u izabranoj školskoj godini.",
      );
    for (const { subject_id, kind } of offered) {
      const key = { student_id: id, subject_id, academic_year: year, kind };
      const where = { student_id_subject_id_academic_year_kind: key };
      const current = await tx.enrollmentGroup.findUnique({ where });
      if (current?.group_code === group) continue;
      const future = {
        student_id: id,
        session: {
          academic_year: year,
          subject_id,
          kind,
          start_at: { gt: BigInt(now) },
        },
      };
      if (
        await tx.attendance.findFirst({
          where: {
            ...future,
            OR: [{ status: { not: null } }, { changes: { some: {} } }],
          },
        })
      ) {
        return fail(
          409,
          "Budući čas već ima upisanu evidenciju; grupa nije promenjena.",
        );
      }
      await tx.enrollmentGroup.upsert({
        where,
        create: { ...key, group_code: group },
        update: { group_code: group },
      });
      await tx.attendance.deleteMany({ where: future });
      await attachClassMembers(
        tx,
        Prisma.sql`student_id = ${id} AND start_at > ${now}
        AND class_id IN (SELECT id FROM classes WHERE academic_year = ${year} AND subject_id = ${subject_id} AND kind = ${kind})`,
      );
    }
    return { ok: true };
  });
});
