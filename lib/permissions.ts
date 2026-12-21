import { z } from "zod";
import { fail, type User } from "./http";
import type { Prisma, Transaction } from "./prisma";

export const schoolYear = z
  .string()
  .regex(/^\d{4}\/\d{2}$/)
  .refine(
    (value) =>
      String(Number(value.slice(0, 4)) + 1).slice(-2) === value.slice(5),
  );
export const organizationContext = z.object({
  subjectId: z.number().int().positive(),
  academicYear: schoolYear,
});

export async function canTeach(
  tx: Transaction,
  user: { id: number; role: string },
  subjectId: number,
  year: string,
  professorOnly = false,
) {
  if (user.role === "admin") return true;
  if (user.role !== "moderator") return false;
  const assignment = await tx.teachingAssignment.findUnique({
    where: {
      user_id_subject_id_academic_year: {
        user_id: user.id,
        subject_id: subjectId,
        academic_year: year,
      },
    },
  });
  return !!assignment && (!professorOnly || assignment.profesor);
}

export async function requireSubject(
  tx: Transaction,
  user: User,
  subjectId: number,
  year: string,
  professorOnly = false,
) {
  if (!(await canTeach(tx, user, subjectId, year, professorOnly))) {
    return fail(
      403,
      professorOnly
        ? "Organizacija je dostupna samo profesoru na ovom predmetu i godini."
        : "Predmet ti nije dodeljen za ovu školsku godinu.",
    );
  }
}

export async function assignedClasses(
  tx: Transaction,
  user: User,
  year?: string,
  subject?: number,
): Promise<Prisma.ClassSessionWhereInput> {
  if (user.role === "admin")
    return { academic_year: year, subject_id: subject };
  const assignments = await tx.teachingAssignment.findMany({
    where: { user_id: user.id, academic_year: year, subject_id: subject },
    select: { subject_id: true, academic_year: true },
  });
  if (subject && !assignments.length)
    return fail(403, "Predmet ti nije dodeljen za izabranu godinu.");
  return { OR: assignments };
}

export async function requireOrganization(
  tx: Transaction,
  user: User,
  year: string,
) {
  if (user.role === "admin") return;
  if (
    user.role !== "moderator" ||
    !(await tx.teachingAssignment.findFirst({
      where: { user_id: user.id, academic_year: year, profesor: true },
    }))
  )
    return fail(
      403,
      "Organizacija je dostupna samo administratoru i profesorima na predmetu.",
    );
}
