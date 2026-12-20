import { z } from "zod";
import { all, get, run, transaction } from "../../../lib/db";
import { validDate } from "../../../lib/dates";
import { api, body, fail, requireUser } from "../../../lib/http";

const dateField = z.string().refine(validDate);

export const GET = api((request) => {
  requireUser(request);
  const year = z.string().regex(/^\d{4}$/).parse(request.nextUrl.searchParams.get("year"));
  return all("SELECT * FROM non_teaching_days WHERE date BETWEEN ? AND ? ORDER BY date", `${year}-01-01`, `${year}-12-31`);
});

export const POST = api(async (request) => {
  requireUser(request, "admin");
  const { date, name } = await body(request, z.object({ date: dateField, name: z.string().trim().min(1).max(150) }));
  return transaction(() => {
    if (get("SELECT id FROM classes WHERE date = ? AND cancelled = 0 LIMIT 1", date)) {
      return fail(409, "Prvo pomeri ili otkaži zakazane časove za taj dan.");
    }
    run(`INSERT INTO non_teaching_days VALUES (?, ?) ON CONFLICT(date) DO UPDATE SET name = excluded.name`, date, name);
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  requireUser(request, "admin");
  const { date } = await body(request, z.object({ date: dateField }));
  run("DELETE FROM non_teaching_days WHERE date = ?", date);
  return { ok: true };
});
