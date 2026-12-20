import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { validDate } from "../../../lib/dates";
import { api, body, fail, requireUser } from "../../../lib/http";

const dateField = z.string().refine(validDate);

export const GET = api(async (request) => {
  await requireUser(request);
  const year = z.string().regex(/^\d{4}$/).parse(request.nextUrl.searchParams.get("year"));
  return prisma.nonTeachingDay.findMany({
    where: { date: { gte: `${year}-01-01`, lte: `${year}-12-31` } }, orderBy: { date: "asc" },
  });
});

export const POST = api(async (request) => {
  await requireUser(request, "admin");
  const { date, name } = await body(request, z.object({ date: dateField, name: z.string().trim().min(1).max(150) }));
  return prisma.$transaction(async (tx) => {
    if (await tx.classSession.findFirst({ where: { date, cancelled: 0 }, select: { id: true } })) {
      return fail(409, "Prvo pomeri ili otkaži zakazane časove za taj dan.");
    }
    await tx.nonTeachingDay.upsert({ where: { date }, create: { date, name }, update: { name } });
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  await requireUser(request, "admin");
  const { date } = await body(request, z.object({ date: dateField }));
  await prisma.nonTeachingDay.deleteMany({ where: { date } });
  return { ok: true };
});
