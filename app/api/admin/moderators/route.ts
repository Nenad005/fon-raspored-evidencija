import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, body, fail, requireUser } from "../../../../lib/http";

const fields = z.object({ userId: z.number().int().positive(), subjectId: z.number().int().positive() });

export const POST = api(async (request) => {
  await requireUser(request, "admin");
  const { userId, subjectId } = await body(request, fields);
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { id: userId, role: "moderator" } });
    const subject = await tx.subject.findUnique({ where: { id: subjectId } });
    if (!user?.department || subject?.department !== user.department) {
      return fail(409, "Moderator mora biti sa iste katedre kao i predmet.");
    }
    const assignment = { user_id: userId, subject_id: subjectId };
    await tx.moderator.upsert({
      where: { user_id_subject_id: assignment }, create: assignment, update: {},
    });
    return { ok: true };
  });
});

export const DELETE = api(async (request) => {
  await requireUser(request, "admin");
  const { userId, subjectId } = await body(request, fields);
  await prisma.moderator.deleteMany({ where: { user_id: userId, subject_id: subjectId } });
  return { ok: true };
});
