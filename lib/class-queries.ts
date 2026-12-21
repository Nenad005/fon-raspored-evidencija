import { Prisma, prisma, type Transaction } from "./prisma";
import type { ClassRow } from "./schedule";

const include = {
  subject: true,
  groups: { orderBy: { group_code: "asc" } },
} satisfies Prisma.ClassSessionInclude;
type Entry = Prisma.ClassSessionGetPayload<{ include: typeof include }>;

export function formatClass(entry: Entry): ClassRow {
  return {
    id: entry.id,
    subject_id: entry.subject_id,
    subject: entry.subject.name,
    date: entry.date,
    kind: entry.kind === "P" ? "P" : "V",
    start_at: Number(entry.start_at),
    end_at: Number(entry.end_at),
    room: entry.room,
    cancelled: entry.cancelled,
    groups: entry.groups.map((group) => group.group_code).join(", "),
  };
}

export function attendanceStatus(
  session: { cancelled: number; end_at: bigint },
  entry: {
    status: string | null;
    guest?: number;
    linked_class_id?: number | null;
  },
) {
  if (session.cancelled) return "cancelled";
  // The student's own class, attended in another group's slot of the same week.
  if (!entry.guest && entry.linked_class_id) return "elsewhere";
  if (entry.status) return entry.status;
  if (session.end_at > BigInt(Date.now())) return "scheduled";
  return "absent";
}

export async function studentSchedule(id: number, from: string, to: string) {
  const entries = await prisma.attendance.findMany({
    where: { student_id: id, session: { date: { gte: from, lte: to } } },
    include: { session: { include } },
    orderBy: [
      { session: { start_at: "asc" } },
      { session: { subject: { name: "asc" } } },
    ],
  });
  return entries.map((entry) => ({
    ...formatClass(entry.session),
    status: attendanceStatus(entry.session, entry),
    guest: Boolean(entry.guest),
  }));
}

export async function classSchedule(
  from: string,
  to: string,
  group: string,
  subject?: number,
  year?: string,
) {
  const entries = await prisma.classSession.findMany({
    where: {
      date: { gte: from, lte: to },
      subject_id: subject,
      academic_year: year,
      ...(group && { groups: { some: { group_code: group } } }),
    },
    include,
    orderBy: [{ start_at: "asc" }, { subject: { name: "asc" } }],
  });
  return entries.map(formatClass);
}

export async function attachClassMembers(tx: Transaction, filter: Prisma.Sql) {
  await tx.$executeRaw`INSERT OR IGNORE INTO attendance (class_id, student_id, group_code)
    SELECT class_id, student_id, group_code FROM class_members WHERE ${filter}`;
}
