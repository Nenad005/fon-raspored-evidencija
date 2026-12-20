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
    const yearGroups = await tx.studentYearGroup.findMany({ where: { student_id: id, academic_year: year } });
    if (yearGroups.length) {
      const previous = yearGroups.find((entry) => entry.study_year === next.year);
      if (!previous) return fail(409, "Student nema dodelu za tu godinu predmeta u izabranoj školskoj godini.");
      const old = await tx.studyGroup.findUnique({ where: { code: previous.group_code } });
      if (next.module || old?.program !== next.program) return fail(409, "Izaberi grupu bez modula, sa iste godine predmeta i smera.");
      if (previous.group_code === group) return { ok: true };
      await tx.studentYearGroup.update({
        where: { student_id_academic_year_study_year: { student_id: id, academic_year: year, study_year: next.year } },
        data: { group_code: group },
      });
      const subjects = await tx.subjectStudyYear.findMany({ where: { program: next.program, study_year: next.year } });
      const ids = subjects.map((subject) => subject.subject_id);
      await tx.enrollmentGroup.updateMany({ where: { student_id: id, academic_year: year, subject_id: { in: ids }, group_code: previous.group_code }, data: { group_code: group } });
      const latest = [...yearGroups].sort((a, b) => b.study_year - a.study_year)[0];
      if (latest.study_year === next.year && year === academicYear(localDate())) {
        await tx.user.update({ where: { id }, data: { group_code: group } });
      }
      const future = { student_id: id, session: { academic_year: year, subject_id: { in: ids }, start_at: { gt: BigInt(now) } } };
      if (await tx.attendance.findFirst({ where: { ...future, OR: [{ status: { not: null } }, { changes: { some: {} } }] } })) {
        return fail(409, "Budući čas već ima upisanu evidenciju; grupa nije promenjena.");
      }
      await tx.attendance.deleteMany({ where: future });
      await attachClassMembers(tx, Prisma.sql`student_id = ${id} AND start_at > ${now}
        AND class_id IN (SELECT id FROM classes WHERE academic_year = ${year}
          AND subject_id IN (SELECT subject_id FROM subject_study_years WHERE program = ${next.program} AND study_year = ${next.year}))`, now);
      return { ok: true };
    }
    if (await tx.studentYearGroup.findFirst({ where: { student_id: id } })) {
      return fail(409, "Student nema dodeljene grupe u izabranoj školskoj godini.");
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
