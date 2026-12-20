import { classFields, saveClass } from "../../../lib/admin-classes";
import { api, body, ok, requireUser } from "../../../lib/http";

export const POST = api(async (request) => {
  requireUser(request, "admin");
  return ok(saveClass(await body(request, classFields)), 201);
});
