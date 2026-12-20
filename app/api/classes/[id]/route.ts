import { classFields, saveClass } from "../../../../lib/admin-classes";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../lib/http";
import { run } from "../../../../lib/db";

export const PATCH = api(async (request, context: IdContext) => {
  requireUser(request, "admin");
  return saveClass(await body(request, classFields), await routeId(context));
});

export const DELETE = api(async (request, context: IdContext) => {
  requireUser(request, "admin");
  const changed = run("UPDATE classes SET cancelled = 1 WHERE id = ? AND start_at > ? AND cancelled = 0",
    await routeId(context), Date.now());
  if (!changed.changes) return fail(409, "Moguće je otkazati samo aktivan budući čas.");
  return { ok: true };
});
