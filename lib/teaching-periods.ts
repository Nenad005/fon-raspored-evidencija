import { localDate, periodForDate } from "./dates";
import { prisma } from "./prisma";

export async function teachingCalendar() {
  const today = localDate();
  const periods = await prisma.teachingPeriod.findMany({
    orderBy: { date_from: "asc" },
  });
  return { today, periods, current: periodForDate(periods, today) };
}
