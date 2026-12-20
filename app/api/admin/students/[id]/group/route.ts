import { z } from "zod";
import { get, transaction } from "../../../../../../lib/db";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../../lib/http";
import { moveStudent } from "../../../../../../lib/schedule";

export const PATCH = api(async (request, context: IdContext) => {
  requireUser(request, "admin");
  const id = await routeId(context);
  const { group } = await body(request, z.object({ group: z.string().min(1).max(10) }));
  return transaction(() => {
    const now = Date.now();
    const student = get<{ group_code: string | null }>(
      "SELECT group_code FROM users WHERE role = 'student' AND id = ?", id,
    );
    if (!student) return fail(404, "Student nije pronađen.");
    if (!get("SELECT code FROM groups WHERE code = ?", group)) return fail(404, "Grupa ne postoji.");
    if (student.group_code === group) return { ok: true };
    if (student.group_code && !get(`SELECT 1 FROM groups a JOIN groups b
      ON a.year = b.year AND a.program = b.program AND a.module IS b.module
      WHERE a.code = ? AND b.code = ?`, student.group_code, group)) {
      return fail(409, "Nova grupa mora biti sa iste godine, smera i modula.");
    }
    moveStudent(id, group, now);
    if (get(`SELECT 1 FROM class_members a JOIN class_members b ON b.student_id = a.student_id AND b.class_id > a.class_id
      JOIN classes c1 ON c1.id = a.class_id JOIN classes c2 ON c2.id = b.class_id
      WHERE a.student_id = ? AND c1.start_at > ? AND c2.start_at > ?
        AND c1.cancelled = 0 AND c2.cancelled = 0 AND c1.start_at < c2.end_at AND c2.start_at < c1.end_at`,
    id, now, now)) return fail(409, "Budući časovi se preklapaju u toj grupi.");
    return { ok: true };
  });
});
