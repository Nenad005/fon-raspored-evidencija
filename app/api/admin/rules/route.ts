import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { winter } from "../../../../lib/dates";
import { api, body, fail, requireUser } from "../../../../lib/http";

export const PATCH = api(async (request) => {
  await requireUser(request, "admin");
  const { subjectId, minLectures, minExercises } = await body(request, z.object({
    subjectId: z.number().int().positive(),
    minLectures: z.number().int().min(0).max(100).nullable(),
    minExercises: z.number().int().min(0).max(100).nullable(),
  }));
  if (!await prisma.subject.findUnique({ where: { id: subjectId } })) return fail(404, "Predmet nije pronađen.");
  const key = { subject_id: subjectId, academic_year: winter.year };
  const rules = { min_lectures: minLectures, min_exercises: minExercises };
  await prisma.subjectRule.upsert({
    where: { subject_id_academic_year: key }, create: { ...key, ...rules }, update: rules,
  });
  return { ok: true };
});
