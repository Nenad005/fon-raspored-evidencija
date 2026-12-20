import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { api, body, currentUser, requireUser } from "../../../lib/http";

export const GET = api(async (request) => {
  const user = await (request.nextUrl.searchParams.has("optional") ? currentUser(request) : requireUser(request));
  if (!user) return null;
  const groups = user.role === "student" ? await prisma.studentYearGroup.findMany({
    where: { student_id: user.id }, select: { academic_year: true, study_year: true, group_code: true },
    orderBy: [{ academic_year: "desc" }, { study_year: "asc" }],
  }) : [];
  return { ...user, year_groups: groups, can_organize: user.role === "admin" || (user.role === "moderator" &&
    Boolean(await prisma.teachingAssignment.findFirst({ where: { user_id: user.id, profesor: true } }))) };
});
export const PATCH = api(async (request) => {
  const user = await requireUser(request);
  const fields = await body(request, z.object({ email: z.union([z.email().max(150), z.literal("")]) }));
  await prisma.user.update({ where: { id: user.id }, data: fields });
  return { ...user, email: fields.email };
});
