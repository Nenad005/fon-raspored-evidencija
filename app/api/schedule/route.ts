import { api, fail, requireUser } from "../../../lib/http";
import { prisma } from "../../../lib/prisma";
import { classSchedule, studentSchedule } from "../../../lib/class-queries";
import { requireSubject, schoolYear } from "../../../lib/permissions";
import { academicYear } from "../../../lib/dates";
import { dateRange } from "../../../lib/schedule";

export const GET = api(async (request) => {
  const user = await requireUser(request, "student", "admin", "moderator");
  const query = request.nextUrl.searchParams;
  const from = query.get("from") ?? "",
    to = query.get("to") ?? "";
  if (!dateRange(from, to))
    return fail(400, "Izaberi ispravan period do godinu dana.");
  const holidays = await prisma.nonTeachingDay.findMany({
    where: { date: { gte: from, lte: to } },
    orderBy: { date: "asc" },
  });
  if (user.role === "student")
    return { classes: await studentSchedule(user.id, from, to), holidays };
  if (user.role === "admin" && query.has("student")) {
    const id = Number(query.get("student"));
    if (
      !Number.isInteger(id) ||
      !(await prisma.user.findFirst({ where: { id, role: "student" } }))
    ) {
      return fail(404, "Student nije pronađen.");
    }
    return { classes: await studentSchedule(id, from, to), holidays };
  }
  const subject = query.has("subject")
    ? Number(query.get("subject"))
    : undefined;
  if (subject !== undefined && (!Number.isInteger(subject) || subject < 1))
    return fail(400, "Izaberi predmet.");
  if (user.role === "moderator") {
    if (subject === undefined) return fail(400, "Izaberi predmet.");
    const year = schoolYear.parse(
      query.get("academicYear") ?? academicYear(from),
    );
    await requireSubject(prisma, user, subject, year);
    return {
      classes: await classSchedule(
        from,
        to,
        query.get("group") ?? "",
        subject,
        year,
      ),
      holidays,
    };
  }
  return {
    classes: await classSchedule(from, to, query.get("group") ?? "", subject),
    holidays,
  };
});
