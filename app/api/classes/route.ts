import { classFields, saveClass } from "../../../lib/admin-classes";
import { api, body, ok, requireUser } from "../../../lib/http";

export const POST = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  return ok(await saveClass(await body(request, classFields), user), 201);
});
