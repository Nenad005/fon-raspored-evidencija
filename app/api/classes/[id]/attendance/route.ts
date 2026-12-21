import { z } from "zod";
import { prisma, type Transaction } from "../../../../../lib/prisma";
import { api, body, fail, type IdContext, requireUser, routeId } from "../../../../../lib/http";
import { attendanceStatus, canModerate } from "../../../../../lib/class-queries";
import { moderatedClass, requireActiveClass } from "../../../../../lib/attendance";

const attendanceKey = (class_id: number, student_id: number) => ({
  class_id_student_id: { class_id, student_id },
});

function week(date: string) {
  const day = new Date(`${date}T12:00:00Z`);
  const monday = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86_400_000);
  return { gte: monday.toISOString().slice(0, 10), lte: new Date(monday.getTime() + 6 * 86_400_000).toISOString().slice(0, 10) };
}

// A student enrolled in the subject may attend another group's class. The visit is recorded as a
// guest row and replaces the student's own still-unrecorded class of the same type in that week.
async function checkInElsewhere(tx: Transaction, session: { id: number; subject_id: number; academic_year: string; kind: string; date: string }, studentId: number, staffId: number | null) {
  const enrolled = await tx.enrollment.findFirst({ where: {
    student_id: studentId, subject_id: session.subject_id, academic_year: session.academic_year, student: { role: "student" },
  } });
  if (!enrolled) return fail(404, "Student nije upisan na ovaj predmet.");
  const own = await tx.enrollmentGroup.findFirst({ where: {
    student_id: studentId, subject_id: session.subject_id, academic_year: session.academic_year, kind: session.kind,
  } });
  const home = await tx.attendance.findFirst({
    where: {
      student_id: studentId, guest: 0, status: null, linked_class_id: null, changes: { none: {} },
      session: { subject_id: session.subject_id, academic_year: session.academic_year, kind: session.kind,
        cancelled: 0, date: week(session.date), id: { not: session.id } },
    },
    orderBy: { session: { start_at: "asc" } },
  });
  await tx.attendance.create({ data: {
    class_id: session.id, student_id: studentId, tracked: 1, status: "present", guest: 1,
    group_code: own?.group_code ?? null, linked_class_id: home?.class_id ?? null,
  } });
  if (home) {
    await tx.attendance.update({ where: attendanceKey(home.class_id, studentId), data: { status: "present", linked_class_id: session.id } });
  }
  if (staffId) await tx.attendanceChange.create({ data: {
    class_id: session.id, student_id: studentId, previous: "unrecorded", status: "present",
    reason: "Ručno evidentirano tokom časa; nije njegov termin.", changed_by: staffId, changed_at: BigInt(Date.now()),
  } });
  return { status: "present", guest: true };
}

export const GET = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "admin", "moderator");
  const id = await routeId(context);
  return prisma.$transaction(async (tx) => {
    const session = await tx.classSession.findUnique({ where: { id } });
    if (!session) return fail(404, "Čas nije pronađen.");
    if (user.role === "moderator" && !await canModerate(tx, user.id, session.subject_id, session.academic_year)) {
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
      ...entry.student, group_code: entry.group_code, guest: Boolean(entry.guest), linked: Boolean(entry.linked_class_id),
      status: attendanceStatus(session, entry), last_reason: entry.changes[0]?.reason ?? null,
    }));
  });
});

export const POST = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "student", "moderator", "admin");
  const id = await routeId(context);
  // A QR link opened under a staff account must not become a manual check-in.
  if (user.role !== "student") {
    const payload = await request.clone().json().catch(() => null);
    if (payload && typeof payload === "object" && "token" in payload) return fail(403, "Nemaš dozvolu za ovu akciju.");
  }
  const fields = user.role === "student"
    ? await body(request, z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }))
    : await body(request, z.object({ studentId: z.number().int().positive() }));
  return prisma.$transaction(async (tx) => {
    const session = user.role !== "student"
      ? await moderatedClass(tx, user.id, id)
      : await tx.classSession.findUnique({ where: { id } });
    if (!session) return fail(404, "Čas nije pronađen.");
    requireActiveClass(session);
    if ("token" in fields) {
      const qr = await tx.attendanceQr.findUnique({ where: { class_id: id } });
      if (!qr || qr.token !== fields.token || qr.expires_at <= BigInt(Date.now()) ||
        !await canModerate(tx, qr.created_by, session.subject_id, session.academic_year)) {
        return fail(403, "QR link nije važeći. Skeniraj trenutno prikazani kod.");
      }
    }
    const studentId = "studentId" in fields ? fields.studentId : user.id;
    const where = attendanceKey(id, studentId);
    const row = await tx.attendance.findUnique({ where, include: { session: true } });
    if (!row) return checkInElsewhere(tx, session, studentId, user.role === "student" ? null : user.id);
    if (row.status === "present") return { status: "present" };
    await tx.attendance.update({ where, data: { status: "present" } });
    if (user.role !== "student") await tx.attendanceChange.create({ data: {
      class_id: id, student_id: studentId, previous: attendanceStatus(session, row), status: "present",
      reason: "Ručno evidentirano tokom časa.", changed_by: user.id, changed_at: BigInt(Date.now()),
    } });
    return { status: "present" };
  });
});

export const PATCH = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "moderator", "admin");
  const id = await routeId(context);
  const change = z.object({
    studentId: z.number().int().positive(), status: z.enum(["present", "absent"]),
    previous: z.enum(["present", "absent", "unrecorded"]),
    reason: z.string().trim().min(1).max(300),
  });
  const { changes } = await body(request, z.object({
    changes: z.array(change).min(1).max(2000).refine((rows) => new Set(rows.map((row) => row.studentId)).size === rows.length),
  }));
  return prisma.$transaction(async (tx) => {
    const now = BigInt(Date.now());
    const session = await moderatedClass(tx, user.id, id);
    if (session.cancelled || now < session.end_at) return fail(409, "Moguća je izmena samo za održani čas.");
    for (const fields of changes) {
      const where = attendanceKey(id, fields.studentId);
      const row = await tx.attendance.findUnique({ where });
      if (!row) return fail(404, "Student nije dodeljen času.");
      if (row.linked_class_id) return fail(409, "Prisustvo u drugom terminu se ne menja kroz ovu tabelu.");
      const previous = attendanceStatus(session, row);
      if (previous !== fields.previous) return fail(409, "Evidencija je u međuvremenu promenjena. Osveži tabelu i proveri izmene.");
      if (previous !== fields.status) {
        await tx.attendance.update({ where, data: { status: fields.status } });
        await tx.attendanceChange.create({ data: {
          class_id: id, student_id: fields.studentId, previous, status: fields.status,
          reason: fields.reason, changed_by: user.id, changed_at: now,
        } });
      }
    }
    return { ok: true };
  });
});
