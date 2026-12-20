import { z } from "zod";
import { all, get, run, transaction } from "../../../../../lib/db";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../lib/http";
import { statusSql } from "../../../../../lib/schedule";

type ClassEntry = { subject_id: number; start_at: number; end_at: number; cancelled: number };

function getClass(id: number) {
  return get<ClassEntry>("SELECT * FROM classes WHERE id = ?", id) ?? fail(404, "Čas nije pronađen.");
}

function checkModerator(id: number, classEntry: ClassEntry) {
  if (!get("SELECT 1 FROM moderators WHERE user_id = ? AND subject_id = ?", id, classEntry.subject_id)) {
    fail(403, "Predmet ti nije dodeljen.");
  }
}

export const GET = api(async (request, context: IdContext) => {
  const user = requireUser(request, "admin", "moderator");
  const id = await routeId(context);
  const classEntry = getClass(id);
  if (user.role === "moderator") checkModerator(user.id, classEntry);
  return all(`SELECT u.id, u.username, u.first_name, u.last_name, ${statusSql} AS status,
    (SELECT reason FROM attendance_changes WHERE class_id = c.id AND student_id = u.id ORDER BY id DESC LIMIT 1) AS last_reason
    FROM attendance a JOIN classes c ON c.id = a.class_id JOIN users u ON u.id = a.student_id
    WHERE c.id = ? ORDER BY u.last_name, u.first_name`, Date.now(), id);
});

export const POST = api(async (request, context: IdContext) => {
  const user = requireUser(request, "student");
  const id = await routeId(context);
  return transaction(() => {
    const row = get<ClassEntry & { status: string | null }>(`SELECT c.*, a.status FROM classes c
      JOIN attendance a ON a.class_id = c.id WHERE c.id = ? AND a.student_id = ?`, id, user.id);
    if (!row) return fail(404, "Čas nije u tvom rasporedu.");
    const now = Date.now();
    if (row.cancelled) return fail(409, "Čas je otkazan.");
    if (row.status === "present") return { status: "present" };
    if (now < row.start_at || now >= row.end_at) return fail(409, "Prisustvo se potvrđuje samo tokom časa.");
    run("UPDATE attendance SET status = 'present' WHERE class_id = ? AND student_id = ?", id, user.id);
    return { status: "present" };
  });
});

export const PATCH = api(async (request, context: IdContext) => {
  const user = requireUser(request, "moderator");
  const id = await routeId(context);
  const fields = await body(request, z.object({
    studentId: z.number().int().positive(), status: z.enum(["present", "absent"]),
    reason: z.string().trim().min(1).max(300),
  }));
  return transaction(() => {
    const now = Date.now();
    const classEntry = getClass(id);
    checkModerator(user.id, classEntry);
    if (classEntry.cancelled || now < classEntry.end_at) return fail(409, "Moguća je izmena samo za održani čas.");
    const row = get<{ status: string }>(`SELECT ${statusSql} AS status FROM attendance a
      JOIN classes c ON c.id = a.class_id WHERE c.id = ? AND a.student_id = ?`, now, id, fields.studentId);
    if (!row) return fail(404, "Student nije dodeljen času.");
    if (row.status !== fields.status) {
      run("UPDATE attendance SET status = ? WHERE class_id = ? AND student_id = ?", fields.status, id, fields.studentId);
      run(`INSERT INTO attendance_changes (class_id, student_id, previous, status, reason, changed_by, changed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, id, fields.studentId, row.status, fields.status, fields.reason, user.id, now);
    }
    return { status: fields.status };
  });
});
