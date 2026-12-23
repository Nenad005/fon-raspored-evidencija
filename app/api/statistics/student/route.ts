import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, fail, requireUser } from "../../../../lib/http";
import { organizationContext, requireSubject } from "../../../../lib/permissions";
import { attendanceWeeks } from "../../../../lib/attendance-heatmap";

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const query = request.nextUrl.searchParams;
  const { subjectId, academicYear, studentId } = organizationContext
    .extend({ studentId: z.number().int().positive().optional() })
    .parse({
      subjectId: Number(query.get("subjectId")),
      academicYear: query.get("academicYear"),
      studentId: query.has("studentId")
        ? Number(query.get("studentId"))
        : undefined,
    });
  const group = query.get("group") || undefined;
  return prisma.$transaction(async (tx) => {
    await requireSubject(tx, user, subjectId, academicYear);
    const subject = await tx.subject.findUnique({ where: { id: subjectId } });
    if (!subject) return fail(404, "Predmet nije pronađen.");
    const entries = await tx.attendance.findMany({
      where: {
        student_id: studentId,
        group_code: group,
        NOT: { guest: 1, linked_class_id: { not: null } },
        session: {
          subject_id: subjectId,
          academic_year: academicYear,
          cancelled: 0,
        },
      },
      include: { session: true },
      orderBy: { session: { start_at: "asc" } },
    });
    const period = await tx.teachingPeriod.findUnique({
      where: {
        academic_year_semester: {
          academic_year: academicYear,
          semester: subject.semester,
        },
      },
    });
    // Include rescheduled classes outside the official semester as well.
    const bounds = [
      ...(period ? [period.date_from, period.date_to] : []),
      ...entries.map((entry) => entry.session.date),
    ].sort();
    return {
      weeks: bounds.length ? attendanceWeeks(bounds[0], bounds.at(-1)!) : [],
      classes: entries.map((entry) => ({
        student_id: entry.student_id,
        id: entry.class_id,
        kind: entry.session.kind,
        date: entry.session.date,
        start_at: Number(entry.session.start_at),
        end_at: Number(entry.session.end_at),
        room: entry.session.room,
        group: entry.group_code,
        status: entry.status,
        elsewhere: !entry.guest && entry.linked_class_id !== null,
      })),
      serverNow: Date.now(),
    };
  });
});
