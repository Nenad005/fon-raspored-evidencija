import { classFields, saveClass } from "../../../../lib/admin-classes";
import {
  api,
  body,
  fail,
  type IdContext,
  requireUser,
  routeId,
} from "../../../../lib/http";
import { prisma } from "../../../../lib/prisma";
import { formatClass } from "../../../../lib/class-queries";
import { requireSubject } from "../../../../lib/permissions";

export const GET = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "admin", "moderator");
  const item = await prisma.classSession.findUnique({
    where: { id: await routeId(context) },
    include: { subject: true, groups: { orderBy: { group_code: "asc" } } },
  });
  if (!item) return fail(404, "Čas nije pronađen.");
  await requireSubject(prisma, user, item.subject_id, item.academic_year);
  return { item: formatClass(item), serverNow: Date.now() };
});

export const PATCH = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "admin", "moderator");
  return saveClass(
    await body(request, classFields),
    user,
    await routeId(context),
  );
});

export const DELETE = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  const changed = await prisma.classSession.updateMany({
    where: {
      id: await routeId(context),
      start_at: { gt: BigInt(Date.now()) },
      cancelled: 0,
    },
    data: { cancelled: 1 },
  });
  if (!changed.count)
    return fail(409, "Moguće je otkazati samo aktivan budući čas.");
  return { ok: true };
});
