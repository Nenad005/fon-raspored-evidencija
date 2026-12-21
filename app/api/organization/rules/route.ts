import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, body, fail, requireUser } from "../../../../lib/http";
import {
  organizationContext,
  requireSubject,
} from "../../../../lib/permissions";

export const PATCH = api(async (request) => {
  const user = await requireUser(request, "moderator");
  const percent = z.number().int().min(0).max(100).nullable();
  const data = await body(
    request,
    organizationContext.extend({ minimumP: percent, minimumV: percent }),
  );
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, data.subjectId, data.academicYear, true);
    if (!(await tx.subject.findUnique({ where: { id: data.subjectId } })))
      return fail(404, "Predmet nije pronađen.");
    const key = {
      subject_id: data.subjectId,
      academic_year: data.academicYear,
    };
    const values = {
      minimum_percent_p: data.minimumP,
      minimum_percent_v: data.minimumV,
    };
    await tx.subjectRule.upsert({
      where: { subject_id_academic_year: key },
      create: { ...key, ...values },
      update: values,
    });
    return { ok: true };
  });
});
