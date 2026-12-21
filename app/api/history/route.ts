import { prisma } from "../../../lib/prisma";
import { api, requireUser } from "../../../lib/http";
import { attendanceRequirement } from "../../../lib/attendance-rules";

export const GET = api(async (request) => {
  const user = await requireUser(request, "student");
  const rows = await prisma.$queryRaw<{
    academic_year: string; source: string; name: string; lecture_hours: number; exercise_hours: number;
    minimum_percent_p: number | null; minimum_percent_v: number | null;
    present_p: number; present_v: number; planned_p: number; planned_v: number; absences: number; unrecorded: number; scheduled: number;
  }[]>`SELECT e.academic_year, e.source, s.name,
    s.lecture_hours, s.exercise_hours, r.minimum_percent_p, r.minimum_percent_v,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'P' AND a.status = 'present' THEN 1 ELSE 0 END) AS present_p,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'V' AND a.status = 'present' THEN 1 ELSE 0 END) AS present_v,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'P' THEN 1 ELSE 0 END) AS planned_p,
    SUM(CASE WHEN c.cancelled = 0 AND c.kind = 'V' THEN 1 ELSE 0 END) AS planned_v,
    SUM(CASE WHEN c.cancelled = 0 AND c.end_at <= ${Date.now()} AND (a.status = 'absent'
      OR (a.status IS NULL AND a.tracked = 1)) THEN 1 ELSE 0 END) AS absences,
    SUM(CASE WHEN c.cancelled = 0 AND c.end_at <= ${Date.now()} AND a.status IS NULL AND a.tracked = 0
      THEN 1 ELSE 0 END) AS unrecorded,
    COUNT(c.id) AS scheduled
    FROM enrollments e JOIN subjects s ON s.id = e.subject_id
    LEFT JOIN subject_rules r ON r.subject_id = s.id AND r.academic_year = e.academic_year
    LEFT JOIN classes c ON c.subject_id = s.id AND c.academic_year = e.academic_year
      AND EXISTS (SELECT 1 FROM attendance WHERE class_id = c.id AND student_id = e.student_id
        AND NOT (guest = 1 AND linked_class_id IS NOT NULL))
    LEFT JOIN attendance a ON a.class_id = c.id AND a.student_id = e.student_id
    WHERE e.student_id = ${user.id} GROUP BY e.academic_year, s.id ORDER BY e.academic_year DESC, s.name`;
  return rows.map((row) => ({
    ...row,
    lectures: attendanceRequirement(Number(row.planned_p), Number(row.present_p), row.minimum_percent_p === null ? null : Number(row.minimum_percent_p)),
    exercises: attendanceRequirement(Number(row.planned_v), Number(row.present_v), row.minimum_percent_v === null ? null : Number(row.minimum_percent_v)),
  }));
});
