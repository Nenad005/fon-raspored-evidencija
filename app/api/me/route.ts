import { z } from "zod";
import { run } from "../../../lib/db";
import { api, body, requireUser } from "../../../lib/http";

export const GET = api((request) => requireUser(request));
export const PATCH = api(async (request) => {
  const user = requireUser(request);
  const fields = await body(request, z.object({ email: z.union([z.email().max(150), z.literal("")]) }));
  run("UPDATE users SET email = ? WHERE id = ?", fields.email, user.id);
  return { ...user, email: fields.email };
});
