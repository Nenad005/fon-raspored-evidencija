import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { api, body, currentUser, requireUser } from "../../../lib/http";

export const GET = api((request) => request.nextUrl.searchParams.has("optional") ? currentUser(request) : requireUser(request));
export const PATCH = api(async (request) => {
  const user = await requireUser(request);
  const fields = await body(request, z.object({ email: z.union([z.email().max(150), z.literal("")]) }));
  await prisma.user.update({ where: { id: user.id }, data: fields });
  return { ...user, email: fields.email };
});
