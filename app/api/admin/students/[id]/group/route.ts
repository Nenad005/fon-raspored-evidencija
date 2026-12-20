import { z } from "zod";
import { Prisma, prisma } from "../../../../../../lib/prisma";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../../lib/http";
import { attachClassMembers } from "../../../../../../lib/class-queries";
import { academicYear, localDate } from "../../../../../../lib/dates";
import { schoolYear } from "../../../../../../lib/permissions";

export const PATCH = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  const id = await routeId(context);
  const { group, academicYear: selectedYear } = await body(request, z.object({
    group: z.string().min(1).max(10), academicYear: schoolYear.optional(),
  }));
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const student = await tx.user.findFirst({ where: { id, role: "student" }, include: { group: true } });
    if (!student) return fail(404, "Student nije pronađen.");
    const next = await tx.studyGroup.findUnique({ where: { code: group } });
    if (!next) return fail(404, "Grupa ne postoji.");
    const year = selectedYear ?? academicYear(localDate());
    const current = await tx.enrollmentGroup.findMany({ where: { student_id: id, academic_year: year } });
    if (current.length) {
      // Move only subjects whose timetable already lists the new group for the same class type.
      const offered = await tx.classGroup.findMany({
        where: { group_code: group, session: { academic_year: year, cancelled: 0 } },
        select: { session: { select: { subject_id: true, kind: true } } },
      });
      const keys = new Set(offered.map(({ session }) => `${session.subject_id}:${session.kind}`));
      const moved = current.filter((row) => row.group_code !== group && keys.has(`${row.subject_id}:${row.kind}`));
      if (!moved.length) {
        if (current.some((row) => row.group_code === group)) return { ok: true };
        return fail(409, "Izabrana grupa nema termine za predmete ovog studenta u izabranoj školskoj godini.");
      }
      const ids = [...new Set(moved.map((row) => row.subject_id))];
      const future = { student_id: id, session: { academic_year: year, subject_id: { in: ids }, start_at: { gt: BigInt(now) } } };
      if (await tx.attendance.findFirst({ where: { ...future, OR: [{ status: { not: null } }, { changes: { some: {} } }] } })) {
        return fail(409, "Budući čas već ima upisanu evidenciju; grupa nije promenjena.");
      }
      for (const row of moved) {
        await tx.enrollmentGroup.update({
          where: { student_id_subject_id_academic_year_kind: { student_id: id, subject_id: row.subject_id, academic_year: year, kind: row.kind } },
          data: { group_code: group },
        });
      }
      if (moved.some((row) => row.group_code === student.group_code)) {
        await tx.user.update({ where: { id }, data: { group_code: group } });
      }
      await tx.attendance.deleteMany({ where: future });
      await attachClassMembers(tx, Prisma.sql`student_id = ${id} AND start_at > ${now}
        AND class_id IN (SELECT id FROM classes WHERE academic_year = ${year} AND subject_id IN (${Prisma.join(ids)}))`, now);
      return { ok: true };
    }
    if (student.group_code === group) return { ok: true };
    if (student.group && (student.group.year !== next.year ||
      student.group.program !== next.program)) {
      return fail(409, "Nova grupa mora biti sa iste godine i smera.");
    }
    await tx.user.update({ where: { id }, data: { group_code: group } });
    const conflicts = await tx.$queryRaw<unknown[]>`SELECT 1 FROM class_members a
      JOIN class_members b ON b.student_id = a.student_id AND b.class_id > a.class_id
      JOIN classes c1 ON c1.id = a.class_id JOIN classes c2 ON c2.id = b.class_id
      WHERE a.student_id = ${id} AND c1.start_at > ${now} AND c2.start_at > ${now}
        AND c1.cancelled = 0 AND c2.cancelled = 0 AND c1.start_at < c2.end_at AND c2.start_at < c1.end_at LIMIT 1`;
    if (conflicts.length) return fail(409, "Budući časovi se preklapaju u toj grupi.");
    await tx.attendance.deleteMany({ where: { student_id: id, session: { start_at: { gt: BigInt(now) } } } });
    await attachClassMembers(tx, Prisma.sql`student_id = ${id} AND start_at > ${now}`, now);
    return { ok: true };
  });
});
