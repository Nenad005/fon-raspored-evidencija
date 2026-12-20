import { z } from "zod";
import { get, run } from "../../../../lib/db";
import { winter } from "../../../../lib/dates";
import { api, body, fail, requireUser } from "../../../../lib/http";

export const PATCH = api(async (request) => {
  requireUser(request, "admin");
  const { subjectId, minLectures, minExercises } = await body(request, z.object({
    subjectId: z.number().int().positive(),
    minLectures: z.number().int().min(0).max(100).nullable(),
    minExercises: z.number().int().min(0).max(100).nullable(),
  }));
  if (!get("SELECT id FROM subjects WHERE id = ?", subjectId)) return fail(404, "Predmet nije pronađen.");
  run(`INSERT INTO subject_rules (subject_id, academic_year, min_lectures, min_exercises)
    VALUES (?, ?, ?, ?) ON CONFLICT(subject_id, academic_year)
    DO UPDATE SET min_lectures = excluded.min_lectures, min_exercises = excluded.min_exercises`,
  subjectId, winter.year, minLectures, minExercises);
  return { ok: true };
});
