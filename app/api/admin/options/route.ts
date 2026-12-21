import { prisma } from "../../../../lib/prisma";
import { api, requireUser } from "../../../../lib/http";
import { assignedClasses } from "../../../../lib/permissions";

const person = { id: true, first_name: true, last_name: true } as const;

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  if (
    user.role === "moderator" ||
    request.nextUrl.searchParams.has("filters")
  ) {
    const subjects = await prisma.subject.findMany({
      where:
        user.role === "admin"
          ? {}
          : { assignments: { some: { user_id: user.id } } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    if (!request.nextUrl.searchParams.has("filters")) return { subjects };
    const scope = await assignedClasses(prisma, user);
    const groups = await prisma.studyGroup.findMany({
      where:
        user.role === "admin"
          ? {}
          : {
              OR: [
                { classes: { some: { session: scope } } },
                { attendance: { some: { session: scope } } },
              ],
            },
      select: { code: true },
    });
    return {
      subjects,
      groups: groups.sort((a, b) =>
        a.code.localeCompare(b.code, "sr", { numeric: true }),
      ),
    };
  }
  const [groups, subjects, students, studentGroups] = await Promise.all([
    prisma.studyGroup.findMany({ orderBy: { year: "asc" } }),
    prisma.subject.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({
      where: { role: "student" },
      select: { ...person, username: true, program: true },
      orderBy: [{ last_name: "asc" }, { first_name: "asc" }],
    }),
    prisma.enrollmentGroup.findMany({
      select: { student_id: true, academic_year: true, group_code: true },
      distinct: ["student_id", "academic_year", "group_code"],
    }),
  ]);
  const byStudent = new Map<
    number,
    { academic_year: string; group_code: string }[]
  >();
  for (const { student_id, ...group } of studentGroups)
    byStudent.set(student_id, [...(byStudent.get(student_id) ?? []), group]);
  return {
    groups: groups.sort((a, b) =>
      a.code.localeCompare(b.code, "sr", { numeric: true }),
    ),
    subjects,
    students: students.map((student) => ({
      ...student,
      groups: byStudent.get(student.id) ?? [],
    })),
  };
});
