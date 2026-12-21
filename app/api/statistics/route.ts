import { z } from "zod";
import { prisma } from "../../../lib/prisma";
import { api, fail, requireUser } from "../../../lib/http";
import { dateRange } from "../../../lib/schedule";
import { assignedClasses, schoolYear } from "../../../lib/permissions";
import { attendanceRequirement } from "../../../lib/attendance-rules";

export const GET = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  const query = request.nextUrl.searchParams;
  const from = query.get("from") ?? "",
    to = query.get("to") ?? "";
  const group = query.get("group") ?? "";
  const subject = query.get("subject")
    ? z.coerce.number().int().positive().parse(query.get("subject"))
    : undefined;
  const year = query.get("academicYear")
    ? schoolYear.parse(query.get("academicYear"))
    : undefined;
  if (!dateRange(from, to))
    return fail(400, "Izaberi ispravan period do godinu dana.");
  return prisma.$transaction(async (tx) => {
    const sessions = await tx.classSession.findMany({
      where: {
        ...(await assignedClasses(tx, user, year, subject)),
        cancelled: 0,
      },
      include: {
        subject: { include: { rules: true } },
        attendance: {
          where: group ? { group_code: group } : {},
          include: {
            student: {
              select: {
                id: true,
                username: true,
                first_name: true,
                last_name: true,
              },
            },
          },
        },
        groups: true,
      },
    });
    type Student = {
      id: number;
      username: string;
      first_name: string;
      last_name: string;
      planned: number;
      present: number;
    };
    const rows = new Map<
      string,
      {
        name: string;
        subject_id: number;
        academic_year: string;
        kind: string;
        classes: number;
        present: number;
        absent: number;
        minimum_percent: number | null;
        students: Map<number, Student>;
        selected: boolean;
      }
    >();
    const now = BigInt(Date.now());
    for (const session of sessions) {
      if (
        group &&
        !session.groups.some((item) => item.group_code === group) &&
        !session.attendance.length
      )
        continue;
      const key = `${session.subject_id}-${session.academic_year}-${session.kind}`;
      const rule = session.subject.rules.find(
        (item) => item.academic_year === session.academic_year,
      );
      let row = rows.get(key);
      if (!row) {
        row = {
          name: session.subject.name,
          subject_id: session.subject_id,
          academic_year: session.academic_year,
          kind: session.kind,
          classes: 0,
          present: 0,
          absent: 0,
          students: new Map(),
          selected: false,
          minimum_percent:
            (session.kind === "P"
              ? rule?.minimum_percent_p
              : rule?.minimum_percent_v) ?? null,
        };
        rows.set(key, row);
      }
      const inPeriod = session.date >= from && session.date <= to;
      row.selected ||= inPeriod;
      if (inPeriod && session.end_at <= now) row.classes += 1;
      for (const attendance of session.attendance) {
        // A linked guest visit is already counted on the student's own class.
        if (attendance.guest && attendance.linked_class_id) continue;
        let student = row.students.get(attendance.student_id);
        if (!student) {
          student = { ...attendance.student, planned: 0, present: 0 };
          row.students.set(student.id, student);
        }
        student.planned += 1;
        if (attendance.status === "present") student.present += 1;
        if (!inPeriod || session.end_at > now) continue;
        if (attendance.status === "present") row.present += 1;
        else row.absent += 1;
      }
    }
    return [...rows.values()]
      .filter((row) => row.selected)
      .map(({ students, selected, ...row }) => {
        const people = [...students.values()].map((student) => ({
          ...student,
          ...attendanceRequirement(
            student.planned,
            student.present,
            row.minimum_percent,
          ),
        }));
        return {
          ...row,
          planned: people.reduce((sum, item) => sum + item.planned, 0),
          required: people.reduce((sum, item) => sum + item.required, 0),
          meeting_minimum: people.filter((item) => item.meetsMinimum === true)
            .length,
          students: people,
        };
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "sr") ||
          a.academic_year.localeCompare(b.academic_year) ||
          a.kind.localeCompare(b.kind),
      );
  });
});
