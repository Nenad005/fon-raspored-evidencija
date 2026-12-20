import { z } from "zod";
import { get, run, transaction } from "../../../../lib/db";
import { api, body, fail, requireUser } from "../../../../lib/http";

const fields = z.object({ userId: z.number().int().positive(), subjectId: z.number().int().positive() });

export const POST = api(async (request) => {
  requireUser(request, "admin");
  const { userId, subjectId } = await body(request, fields);
  return transaction(() => {
    if (!get(`SELECT 1 FROM users u JOIN subjects s ON u.department = s.department
      WHERE u.id = ? AND s.id = ? AND u.role = 'moderator'`, userId, subjectId)) {
      return fail(409, "Moderator mora biti sa iste katedre kao i predmet.");
    }
    run("INSERT OR IGNORE INTO moderators VALUES (?, ?)", userId, subjectId);
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  requireUser(request, "admin");
  const { userId, subjectId } = await body(request, fields);
  run("DELETE FROM moderators WHERE user_id = ? AND subject_id = ?", userId, subjectId);
  return { ok: true };
});
