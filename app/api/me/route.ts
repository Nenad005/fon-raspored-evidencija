import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import {
  api,
  body,
  currentUser,
  professorYear,
  requireUser,
} from "../../../lib/http";

export const GET = api(async (request) => {
  const user = await (request.nextUrl.searchParams.has("optional")
    ? currentUser(request)
    : requireUser(request));
  if (!user) return null;
  const groups =
    user.role === "student"
      ? (
          await prisma.enrollmentGroup.findMany({
            where: { student_id: user.id },
            select: { academic_year: true, group_code: true },
            distinct: ["academic_year", "group_code"],
          })
        ).sort(
          (a, b) =>
            b.academic_year.localeCompare(a.academic_year) ||
            a.group_code.localeCompare(b.group_code, "sr", { numeric: true }),
        )
      : [];
  return {
    ...user,
    groups,
    can_organize: user.role === "admin" || Boolean(await professorYear(user)),
  };
});
export const PATCH = api(async (request) => {
  const user = await requireUser(request);
  const fields = await body(
    request,
    z.object({ email: z.union([z.email().max(150), z.literal("")]) }),
  );
  await prisma.user.update({ where: { id: user.id }, data: fields });
  return { ...user, email: fields.email };
});
