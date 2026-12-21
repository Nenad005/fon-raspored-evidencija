import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, body, fail, requireUser } from "../../../../lib/http";
import {
  organizationContext,
  requireSubject,
} from "../../../../lib/permissions";

const fields = organizationContext.extend({
  userId: z.number().int().positive(),
  profesor: z.boolean(),
});

export const POST = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const data = await body(request, fields);
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, data.subjectId, data.academicYear, true);
    if (user.role === "admin" && !data.profesor)
      return fail(403, "Administrator dodeljuje samo ovlašćenje profesora.");
    if (
      !(await tx.user.findFirst({
        where: { id: data.userId, role: "moderator" },
      })) ||
      !(await tx.subject.findUnique({ where: { id: data.subjectId } }))
    )
      return fail(404, "Nastavnik ili predmet nije pronađen.");
    const key = {
      user_id: data.userId,
      subject_id: data.subjectId,
      academic_year: data.academicYear,
    };
    await tx.teachingAssignment.upsert({
      where: { user_id_subject_id_academic_year: key },
      create: { ...key, profesor: data.profesor },
      update: { profesor: data.profesor },
    });
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const data = await body(
    request,
    organizationContext.extend({ userId: z.number().int().positive() }),
  );
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, data.subjectId, data.academicYear, true);
    await tx.teachingAssignment.deleteMany({
      where: {
        user_id: data.userId,
        subject_id: data.subjectId,
        academic_year: data.academicYear,
      },
    });
    return { ok: true };
  });
});
