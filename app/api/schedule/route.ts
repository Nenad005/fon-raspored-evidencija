import { api, fail, requireUser } from "../../../lib/http";
import { all, get } from "../../../lib/db";
import { classSchedule, dateRange, studentSchedule } from "../../../lib/schedule";

export const GET = api((request) => {
  const user = requireUser(request, "student", "admin", "moderator");
  const query = request.nextUrl.searchParams;
  const from = query.get("from") ?? "", to = query.get("to") ?? "";
  if (!dateRange(from, to)) return fail(400, "Izaberi ispravan period do godinu dana.");
  const holidays = all("SELECT * FROM non_teaching_days WHERE date BETWEEN ? AND ? ORDER BY date", from, to);
  if (user.role === "student") return { classes: studentSchedule(user.id, from, to), holidays };
  if (user.role === "admin" && query.has("student")) {
    const id = Number(query.get("student"));
    if (!get("SELECT id FROM users WHERE id = ? AND role = 'student'", id)) return fail(404, "Student nije pronađen.");
    return { classes: studentSchedule(id, from, to), holidays };
  }
  const subject = query.has("subject") ? Number(query.get("subject")) : undefined;
  if (user.role === "moderator") {
    if (subject === undefined) return fail(400, "Izaberi predmet.");
    if (!get("SELECT 1 FROM moderators WHERE user_id = ? AND subject_id = ?", user.id, subject)) {
      return fail(403, "Predmet ti nije dodeljen.");
    }
  }
  return { classes: classSchedule(from, to, query.get("group") ?? "", subject), holidays };
});
