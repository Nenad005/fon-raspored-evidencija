import { z } from "zod";
import { Prisma, prisma } from "../../../../../../lib/prisma";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../../lib/http";
import { attachClassMembers } from "../../../../../../lib/class-queries";

export const PATCH = api(async (request, context: IdContext) => {
  await requireUser(request, "admin");
  const id = await routeId(context);
  const { group } = await body(request, z.object({ group: z.string().min(1).max(10) }));
  return prisma.$transaction(async (tx) => {
    const now = Date.now();
    const student = await tx.user.findFirst({ where: { id, role: "student" }, include: { group: true } });
    if (!student) return fail(404, "Student nije pronađen.");
    const next = await tx.studyGroup.findUnique({ where: { code: group } });
    if (!next) return fail(404, "Grupa ne postoji.");
    if (student.group_code === group) return { ok: true };
    if (student.group && (student.group.year !== next.year ||
      student.group.program !== next.program || student.group.module !== next.module)) {
      return fail(409, "Nova grupa mora biti sa iste godine, smera i modula.");
    }
    await tx.user.update({ where: { id }, data: { group_code: group } });
    const conflicts = await tx.$queryRaw<unknown[]>`SELECT 1 FROM class_members a
      JOIN class_members b ON b.student_id = a.student_id AND b.class_id > a.class_id
      JOIN classes c1 ON c1.id = a.class_id JOIN classes c2 ON c2.id = b.class_id
      WHERE a.student_id = ${id} AND c1.start_at > ${now} AND c2.start_at > ${now}
        AND c1.cancelled = 0 AND c2.cancelled = 0 AND c1.start_at < c2.end_at AND c2.start_at < c1.end_at LIMIT 1`;
    if (conflicts.length) return fail(409, "Budući časovi se preklapaju u toj grupi.");
    await tx.attendance.deleteMany({ where: { student_id: id, session: { start_at: { gt: BigInt(now) } } } });
    await attachClassMembers(tx, Prisma.sql`student_id = ${id} AND start_at > ${now}`, now);
    return { ok: true };
  });
});
