import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, requireUser } from "../../../../lib/http";
import { requireSubject, schoolYear } from "../../../../lib/permissions";
import { subjectGroups } from "../../../../lib/subject-groups";

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const subject = z.coerce
    .number()
    .int()
    .positive()
    .parse(request.nextUrl.searchParams.get("subject"));
  const year = schoolYear.parse(
    request.nextUrl.searchParams.get("academicYear"),
  );
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, subject, year, true);
    return { groups: await subjectGroups(tx, subject, year) };
  });
});
