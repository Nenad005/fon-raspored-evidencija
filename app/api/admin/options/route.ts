import { all } from "../../../../lib/db";
import { winter } from "../../../../lib/dates";
import { api, requireUser } from "../../../../lib/http";

export const GET = api((request) => {
  const user = requireUser(request, "admin", "moderator");
  if (user.role === "moderator") {
    return {
      subjects: all(`SELECT s.id, s.name FROM moderators m JOIN subjects s ON s.id = m.subject_id
        WHERE m.user_id = ? ORDER BY s.name`, user.id),
    };
  }
  return {
    groups: all("SELECT * FROM groups ORDER BY year, length(code), code"),
    subjects: all(`SELECT s.*, r.min_lectures, r.min_exercises FROM subjects s
      LEFT JOIN subject_rules r ON r.subject_id = s.id AND r.academic_year = ? ORDER BY s.name`, winter.year),
    students: all(`SELECT id, username, first_name, last_name, group_code FROM users WHERE role = 'student'
      ORDER BY last_name, first_name`),
    moderators: all(`SELECT id, first_name, last_name, department FROM users WHERE role = 'moderator'
      ORDER BY last_name, first_name`),
    assignments: all(`SELECT m.user_id, m.subject_id, s.name, u.first_name, u.last_name
      FROM moderators m JOIN users u ON u.id = m.user_id JOIN subjects s ON s.id = m.subject_id ORDER BY s.name`),
  };
});
