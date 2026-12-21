import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { validDate } from "../../../lib/dates";
import { api, body, fail, requireUser } from "../../../lib/http";
import {
  activityLabels,
  calendarActivity,
  type ActivityDay,
} from "../../../lib/calendar-activities";
import { readSnapshot } from "../../../lib/snapshot";

const dateField = z.string().refine(validDate);
const officialCalendar = readSnapshot().calendar;

export const GET = api(async (request) => {
  await requireUser(request);
  const year = z
    .string()
    .regex(/^\d{4}$/)
    .parse(request.nextUrl.searchParams.get("year"));
  const entries = await prisma.nonTeachingDay.findMany({
    where: { date: { gte: `${year}-01-01`, lte: `${year}-12-31` } },
    orderBy: { date: "asc" },
  });
  const changes = new Map(entries.map(({ date, name }) => [date, name]));
  const result: ActivityDay[] = [];
  for (const [date, name, teaching, , category] of officialCalendar) {
    if (!date.startsWith(`${year}-`)) continue;
    const override = changes.get(date);
    if (teaching || override !== undefined) {
      const activity =
        override !== undefined &&
        (teaching || override !== (name || "Nenastavni dan"))
          ? "break"
          : calendarActivity(category, teaching);
      result.push({
        date,
        name: override ?? (name || activityLabels[activity]),
        activity,
        editable: override !== undefined,
      });
    }
    changes.delete(date);
  }
  for (const [date, name] of changes)
    result.push({ date, name, activity: "break", editable: true });
  return result.sort((a, b) => a.date.localeCompare(b.date));
});

export const POST = api(async (request) => {
  await requireUser(request, "admin");
  const { date, name } = await body(
    request,
    z.object({ date: dateField, name: z.string().trim().min(1).max(150) }),
  );
  return prisma.$transaction(async (tx) => {
    if (
      await tx.classSession.findFirst({
        where: { date, cancelled: 0 },
        select: { id: true },
      })
    ) {
      return fail(409, "Prvo pomeri ili otkaži zakazane časove za taj dan.");
    }
    await tx.nonTeachingDay.upsert({
      where: { date },
      create: { date, name },
      update: { name },
    });
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  await requireUser(request, "admin");
  const { date } = await body(request, z.object({ date: dateField }));
  await prisma.nonTeachingDay.deleteMany({ where: { date } });
  return { ok: true };
});
