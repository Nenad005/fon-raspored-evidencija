import { all } from "../../../lib/db";
import { api, fail, requireUser } from "../../../lib/http";
import { dateRange } from "../../../lib/schedule";

export const GET = api((request) => {
  requireUser(request, "admin");
  const query = request.nextUrl.searchParams;
  const from = query.get("from") ?? "", to = query.get("to") ?? "";
  const group = query.get("group") ?? "", subject = query.get("subject") ?? "";
  if (!dateRange(from, to)) return fail(400, "Izaberi ispravan period do godinu dana.");
  return all(`SELECT s.name, c.kind, COUNT(DISTINCT c.id) AS classes,
    COUNT(CASE WHEN a.status = 'present' THEN 1 END) AS present,
    COUNT(CASE WHEN a.status = 'absent' OR (a.status IS NULL AND a.tracked = 1) THEN 1 END) AS absent,
    COUNT(CASE WHEN a.student_id IS NOT NULL AND a.status IS NULL AND a.tracked = 0 THEN 1 END) AS unrecorded
    FROM classes c JOIN subjects s ON s.id = c.subject_id LEFT JOIN attendance a ON a.class_id = c.id
      AND (? = '' OR a.group_code = ?)
    WHERE c.cancelled = 0 AND c.end_at <= ? AND c.date BETWEEN ? AND ?
      AND (? = '' OR EXISTS (SELECT 1 FROM class_groups WHERE class_id = c.id AND group_code = ?))
      AND (? = '' OR c.subject_id = CAST(? AS INTEGER))
    GROUP BY s.id, c.kind ORDER BY s.name, c.kind`, group, group, Date.now(), from, to, group, group, subject, subject);
});
