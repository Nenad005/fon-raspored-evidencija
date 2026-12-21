import { prisma } from "../../../lib/prisma";
import { api, fail, requireUser } from "../../../lib/http";
import { academicYear, localDate } from "../../../lib/dates";
import {
  requireOrganization,
  requireSubject,
  schoolYear,
} from "../../../lib/permissions";
import { subjectGroups } from "../../../lib/subject-groups";

const person = {
  id: true,
  first_name: true,
  last_name: true,
  username: true,
} as const;

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const year = schoolYear.parse(
    request.nextUrl.searchParams.get("academicYear") ??
      academicYear(localDate()),
  );
  return prisma.$transaction(async (tx) => {
    await requireOrganization(tx, user, year);
    const subjects = await tx.subject.findMany({
      where:
        user.role === "admin"
          ? {}
          : {
              assignments: {
                some: { user_id: user.id, academic_year: year, profesor: true },
              },
            },
      orderBy: { name: "asc" },
    });
    const id = request.nextUrl.searchParams.get("subject");
    if (!id)
      return { subjects, academicYear: year, admin: user.role === "admin" };
    if (!/^[1-9]\d*$/.test(id)) return fail(400, "Izaberi predmet.");
    await requireSubject(tx, user, Number(id), year, true);
    const subject = subjects.find((item) => item.id === Number(id));
    if (!subject) return fail(404, "Predmet nije pronađen.");
    const [team, teachers, groups, rule, slots, period] = await Promise.all([
      tx.teachingAssignment.findMany({
        where: { subject_id: subject.id, academic_year: year },
        include: { user: { select: person } },
      }),
      tx.user.findMany({
        where: { role: "moderator" },
        select: person,
        orderBy: { last_name: "asc" },
      }),
      subjectGroups(tx, subject.id, year),
      tx.subjectRule.findUnique({
        where: {
          subject_id_academic_year: {
            subject_id: subject.id,
            academic_year: year,
          },
        },
      }),
      tx.weeklySlot.findMany({
        where: { subject_id: subject.id, academic_year: year, active: 1 },
        include: { groups: true },
        orderBy: [{ weekday: "asc" }, { start_time: "asc" }],
      }),
      tx.teachingPeriod.findUnique({
        where: {
          academic_year_semester: {
            academic_year: year,
            semester: subject.semester,
          },
        },
      }),
    ]);
    return {
      subjects,
      academicYear: year,
      admin: user.role === "admin",
      subject,
      team,
      teachers,
      groups,
      rule,
      slots,
      period,
    };
  });
});
