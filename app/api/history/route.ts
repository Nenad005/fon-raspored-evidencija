import { prisma } from "../../../lib/prisma";
import { api, requireUser } from "../../../lib/http";

export const GET = api(async (request) => {
  const user = await requireUser(request, "student");
  return prisma.$queryRaw`SELECT e.academic_year, e.source, s.name,
    r.lecture_hours, r.exercise_hours, r.min_lectures, r.min_exercises,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'P' AND a.status = 'present' THEN 1 ELSE 0 END) AS present_p,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'V' AND a.status = 'present' THEN 1 ELSE 0 END) AS present_v,
    SUM(CASE WHEN c.cancelled = 0 AND c.end_at <= ${Date.now()} AND (a.status = 'absent'
      OR (a.status IS NULL AND a.tracked = 1)) THEN 1 ELSE 0 END) AS absences,
    SUM(CASE WHEN c.cancelled = 0 AND c.end_at <= ${Date.now()} AND a.status IS NULL AND a.tracked = 0
      THEN 1 ELSE 0 END) AS unrecorded,
    COUNT(c.id) AS scheduled
    FROM enrollments e JOIN subjects s ON s.id = e.subject_id
    LEFT JOIN subject_rules r ON r.subject_id = s.id AND r.academic_year = e.academic_year
    LEFT JOIN classes c ON c.subject_id = s.id AND c.academic_year = e.academic_year
      AND EXISTS (SELECT 1 FROM attendance WHERE class_id = c.id AND student_id = e.student_id)
    LEFT JOIN attendance a ON a.class_id = c.id AND a.student_id = e.student_id
    WHERE e.student_id = ${user.id} GROUP BY e.academic_year, s.id ORDER BY e.academic_year DESC, s.name`;
});
