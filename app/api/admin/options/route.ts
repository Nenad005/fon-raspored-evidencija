import { prisma } from "../../../../lib/prisma";
import { winter } from "../../../../lib/dates";
import { api, requireUser } from "../../../../lib/http";

const person = { id: true, first_name: true, last_name: true } as const;
const nameOrder = [{ last_name: "asc" }, { first_name: "asc" }] as const;

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  if (user.role === "moderator") {
    const subjects = await prisma.subject.findMany({
      where: { assignments: { some: { user_id: user.id } } },
      select: { id: true, name: true }, orderBy: { name: "asc" },
    });
    return { subjects };
  }
  const [groups, subjects, students, moderators, assignments] = await Promise.all([
    prisma.studyGroup.findMany({ orderBy: { year: "asc" } }),
    prisma.subject.findMany({
      orderBy: { name: "asc" },
      include: { rules: { where: { academic_year: winter.year } } },
    }),
    prisma.user.findMany({
      where: { role: "student" }, select: { ...person, username: true, group_code: true, program: true,
        yearGroups: { select: { academic_year: true, study_year: true, group_code: true } } },
      orderBy: [...nameOrder],
    }),
    prisma.user.findMany({
      where: { role: "moderator" }, select: { ...person, department: true }, orderBy: [...nameOrder],
    }),
    prisma.teachingAssignment.findMany({
      include: { subject: { select: { name: true } }, user: { select: person } },
      orderBy: { subject: { name: "asc" } },
    }),
  ]);
  return {
    groups: groups.sort((a, b) => a.code.localeCompare(b.code, "sr", { numeric: true })),
    subjects: subjects.map(({ rules, ...subject }) => ({
      ...subject, min_lectures: rules[0]?.min_lectures ?? null, min_exercises: rules[0]?.min_exercises ?? null,
    })),
    students: students.map(({ yearGroups, ...student }) => ({ ...student, year_groups: yearGroups })),
    moderators,
    assignments: assignments.map(({ user_id, subject_id, academic_year, profesor, subject, user }) => ({
      user_id, subject_id, academic_year, profesor, ...subject, ...user,
    })),
  };
});
