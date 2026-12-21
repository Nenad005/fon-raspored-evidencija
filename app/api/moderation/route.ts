import { api, fail, requireUser } from "../../../lib/http";
import { prisma } from "../../../lib/prisma";
import { formatClass } from "../../../lib/class-queries";
import { dateRange } from "../../../lib/schedule";
import { assignedClasses } from "../../../lib/permissions";

export const GET = api(async (request) => {
  const user = await requireUser(request, "moderator", "admin");
  const from = request.nextUrl.searchParams.get("from") ?? "";
  const to = request.nextUrl.searchParams.get("to") ?? "";
  if (!dateRange(from, to))
    return fail(400, "Izaberi ispravan period do godinu dana.");
  const subject = request.nextUrl.searchParams.get("subject");
  if (subject && !/^[1-9]\d*$/.test(subject))
    return fail(400, "Izaberi predmet.");
  const now = BigInt(Date.now());
  const include = {
    subject: true,
    groups: { orderBy: { group_code: "asc" as const } },
  };
  const assigned = await assignedClasses(prisma, user);
  const [active, classes] = await Promise.all([
    prisma.classSession.findMany({
      where: {
        ...assigned,
        cancelled: 0,
        start_at: { lte: now },
        end_at: { gt: now },
      },
      include,
      orderBy: { start_at: "asc" },
    }),
    prisma.classSession.findMany({
      where: {
        ...assigned,
        date: { gte: from, lte: to },
        ...(subject ? { subject_id: Number(subject) } : {}),
      },
      include,
      orderBy: { start_at: "asc" },
    }),
  ]);
  return {
    active: active.map(formatClass),
    classes: classes.map(formatClass),
    serverNow: Number(now),
  };
});
