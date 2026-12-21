import { z } from "zod";
import { prisma, type Transaction } from "../../../../../lib/prisma";
import {
  api,
  body,
  fail,
  type IdContext,
  requireUser,
  routeId,
} from "../../../../../lib/http";
import { attendanceStatus } from "../../../../../lib/class-queries";
import { canTeach } from "../../../../../lib/permissions";
import {
  moderatedClass,
  requireActiveClass,
} from "../../../../../lib/attendance";
import { weekFrom } from "../../../../../lib/dates";

const attendanceKey = (class_id: number, student_id: number) => ({
  class_id_student_id: { class_id, student_id },
});

// A student enrolled in the subject may attend another group's class. The visit is recorded as a
// guest row and replaces the student's own still-empty class of the same type in that week.
async function checkInElsewhere(
  tx: Transaction,
  session: {
    id: number;
    subject_id: number;
    academic_year: string;
    kind: string;
    date: string;
  },
  studentId: number,
  staffId: number | null,
) {
  const enrolled = await tx.enrollment.findFirst({
    where: {
      student_id: studentId,
      subject_id: session.subject_id,
      academic_year: session.academic_year,
      student: { role: "student" },
    },
  });
  if (!enrolled) return fail(404, "Student nije upisan na ovaj predmet.");
  const own = await tx.enrollmentGroup.findFirst({
    where: {
      student_id: studentId,
      subject_id: session.subject_id,
      academic_year: session.academic_year,
      kind: session.kind,
    },
  });
  const [monday, sunday] = weekFrom(session.date);
  const home = await tx.attendance.findFirst({
    where: {
      student_id: studentId,
      guest: 0,
      status: null,
      linked_class_id: null,
      changes: { none: {} },
      session: {
        subject_id: session.subject_id,
        academic_year: session.academic_year,
        kind: session.kind,
        cancelled: 0,
        date: { gte: monday, lte: sunday },
        id: { not: session.id },
      },
    },
    orderBy: { session: { start_at: "asc" } },
  });
  await tx.attendance.create({
    data: {
      class_id: session.id,
      student_id: studentId,
      status: "present",
      guest: 1,
      group_code: own?.group_code ?? null,
      linked_class_id: home?.class_id ?? null,
    },
  });
  if (home) {
    await tx.attendance.update({
      where: attendanceKey(home.class_id, studentId),
      data: { status: "present", linked_class_id: session.id },
    });
  }
  if (staffId)
    await tx.attendanceChange.create({
      data: {
        class_id: session.id,
        student_id: studentId,
        previous: "scheduled",
        status: "present",
        reason: "Ručno evidentirano tokom časa; nije njegov termin.",
        changed_by: staffId,
        changed_at: BigInt(Date.now()),
      },
    });
  return { status: "present", guest: true };
}

export const GET = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "admin", "moderator");
  const id = await routeId(context);
  return prisma.$transaction(async (tx) => {
    const session = await moderatedClass(tx, user, id);
    const rows = await tx.attendance.findMany({
      where: { class_id: id },
      include: {
        student: {
          select: {
            id: true,
            username: true,
            first_name: true,
            last_name: true,
          },
        },
        changes: { orderBy: { id: "desc" }, take: 1, select: { reason: true } },
      },
      orderBy: [
        { student: { last_name: "asc" } },
        { student: { first_name: "asc" } },
      ],
    });
    return rows.map((entry) => ({
      ...entry.student,
      group_code: entry.group_code,
      guest: Boolean(entry.guest),
      linked: Boolean(entry.linked_class_id),
      status: attendanceStatus(session, entry),
      last_reason: entry.changes[0]?.reason ?? null,
    }));
  });
});

export const POST = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "student", "moderator", "admin");
  const id = await routeId(context);
  const fields = await body(
    request,
    z.union([
      z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }),
      z.strictObject({ studentId: z.number().int().positive() }),
    ]),
  );
  if ("token" in fields !== (user.role === "student"))
    return fail(403, "Nemaš dozvolu za ovu akciju.");
  return prisma.$transaction(async (tx) => {
    const session =
      user.role !== "student"
        ? await moderatedClass(tx, user, id)
        : await tx.classSession.findUnique({ where: { id } });
    if (!session) return fail(404, "Čas nije pronađen.");
    requireActiveClass(session);
    if ("token" in fields) {
      const qr = await tx.attendanceQr.findUnique({
        where: { class_id: id },
        include: { creator: { select: { id: true, role: true } } },
      });
      if (
        !qr ||
        qr.token !== fields.token ||
        qr.expires_at <= BigInt(Date.now()) ||
        !(await canTeach(
          tx,
          qr.creator,
          session.subject_id,
          session.academic_year,
        ))
      ) {
        return fail(
          403,
          "QR link nije važeći. Skeniraj trenutno prikazani kod.",
        );
      }
    }
    const studentId = "studentId" in fields ? fields.studentId : user.id;
    const where = attendanceKey(id, studentId);
    const row = await tx.attendance.findUnique({ where });
    if (!row)
      return checkInElsewhere(
        tx,
        session,
        studentId,
        user.role === "student" ? null : user.id,
      );
    if (row.status === "present") return { status: "present" };
    await tx.attendance.update({ where, data: { status: "present" } });
    if (user.role !== "student")
      await tx.attendanceChange.create({
        data: {
          class_id: id,
          student_id: studentId,
          previous: attendanceStatus(session, row),
          status: "present",
          reason: "Ručno evidentirano tokom časa.",
          changed_by: user.id,
          changed_at: BigInt(Date.now()),
        },
      });
    return { status: "present" };
  });
});

export const PATCH = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "moderator", "admin");
  const id = await routeId(context);
  const change = z.object({
    studentId: z.number().int().positive(),
    status: z.enum(["present", "absent"]),
    previous: z.enum(["present", "absent"]),
    reason: z.string().trim().min(1).max(300),
  });
  const { changes } = await body(
    request,
    z.object({
      changes: z
        .array(change)
        .min(1)
        .max(2000)
        .refine(
          (rows) =>
            new Set(rows.map((row) => row.studentId)).size === rows.length,
        ),
    }),
  );
  return prisma.$transaction(async (tx) => {
    const now = BigInt(Date.now());
    const session = await moderatedClass(tx, user, id);
    if (session.cancelled || now < session.end_at)
      return fail(409, "Moguća je izmena samo za održani čas.");
    for (const fields of changes) {
      const where = attendanceKey(id, fields.studentId);
      const row = await tx.attendance.findUnique({ where });
      if (!row) return fail(404, "Student nije dodeljen času.");
      if (row.linked_class_id)
        return fail(
          409,
          "Prisustvo u drugom terminu se ne menja kroz ovu tabelu.",
        );
      const previous = attendanceStatus(session, row);
      if (previous !== fields.previous)
        return fail(
          409,
          "Evidencija je u međuvremenu promenjena. Osveži tabelu i proveri izmene.",
        );
      if (previous !== fields.status) {
        await tx.attendance.update({ where, data: { status: fields.status } });
        await tx.attendanceChange.create({
          data: {
            class_id: id,
            student_id: fields.studentId,
            previous,
            status: fields.status,
            reason: fields.reason,
            changed_by: user.id,
            changed_at: now,
          },
        });
      }
    }
    return { ok: true };
  });
});
