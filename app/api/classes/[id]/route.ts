import { classFields, saveClass } from "../../../../lib/admin-classes";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../lib/http";
import { prisma } from "../../../../lib/prisma";

export const PATCH = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  return saveClass(await body(request, classFields), await routeId(context));
});

export const DELETE = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  const changed = await prisma.classSession.updateMany({
    where: { id: await routeId(context), start_at: { gt: BigInt(Date.now()) }, cancelled: 0 },
    data: { cancelled: 1 },
  });
  if (!changed.count) return fail(409, "Moguće je otkazati samo aktivan budući čas.");
  return { ok: true };
});
