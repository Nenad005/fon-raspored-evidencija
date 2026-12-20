import { z } from "zod";
import { prisma } from "../../../../../lib/prisma";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../lib/http";
import { attendanceStatus, canModerate } from "../../../../../lib/class-queries";

const attendanceKey = (class_id: number, student_id: number) => ({
  class_id_student_id: { class_id, student_id },
});

export const GET = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "admin", "moderator");
  const id = await routeId(context);
  return prisma.$transaction(async (tx) => {
    const session = await tx.classSession.findUnique({ where: { id } });
    if (!session) return fail(404, "Čas nije pronađen.");
    if (user.role === "moderator" && !await canModerate(tx, user.id, session.subject_id)) {
      return fail(403, "Predmet ti nije dodeljen.");
    }
    const rows = await tx.attendance.findMany({
      where: { class_id: id },
      include: {
        student: { select: { id: true, username: true, first_name: true, last_name: true } },
        changes: { orderBy: { id: "desc" }, take: 1, select: { reason: true } },
      },
      orderBy: [{ student: { last_name: "asc" } }, { student: { first_name: "asc" } }],
    });
    return rows.map((entry) => ({
      ...entry.student, status: attendanceStatus(session, entry), last_reason: entry.changes[0]?.reason ?? null,
    }));
  });
});

export const POST = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "student");
  const id = await routeId(context);
  return prisma.$transaction(async (tx) => {
    const where = attendanceKey(id, user.id);
    const row = await tx.attendance.findUnique({ where, include: { session: true } });
    if (!row) return fail(404, "Čas nije u tvom rasporedu.");
    const now = BigInt(Date.now());
    if (row.session.cancelled) return fail(409, "Čas je otkazan.");
    if (row.status === "present") return { status: "present" };
    if (now < row.session.start_at || now >= row.session.end_at) return fail(409, "Prisustvo se potvrđuje samo tokom časa.");
    await tx.attendance.update({ where, data: { status: "present" } });
    return { status: "present" };
  });
});

export const PATCH = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "moderator");
  const id = await routeId(context);
  const fields = await body(request, z.object({
    studentId: z.number().int().positive(), status: z.enum(["present", "absent"]),
    reason: z.string().trim().min(1).max(300),
  }));
  return prisma.$transaction(async (tx) => {
    const now = BigInt(Date.now());
    const session = await tx.classSession.findUnique({ where: { id } });
    if (!session) return fail(404, "Čas nije pronađen.");
    if (!await canModerate(tx, user.id, session.subject_id)) return fail(403, "Predmet ti nije dodeljen.");
    if (session.cancelled || now < session.end_at) return fail(409, "Moguća je izmena samo za održani čas.");
    const where = attendanceKey(id, fields.studentId);
    const row = await tx.attendance.findUnique({ where });
    if (!row) return fail(404, "Student nije dodeljen času.");
    const previous = attendanceStatus(session, row);
    if (previous !== fields.status) {
      await tx.attendance.update({ where, data: { status: fields.status } });
      await tx.attendanceChange.create({ data: {
        class_id: id, student_id: fields.studentId, previous, status: fields.status,
        reason: fields.reason, changed_by: user.id, changed_at: now,
      } });
    }
    return { status: fields.status };
  });
});
