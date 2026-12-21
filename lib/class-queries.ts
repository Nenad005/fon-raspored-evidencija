import { Prisma, prisma, type Transaction } from "./prisma";
import type { ClassRow } from "./schedule";

const include = { subject: true, groups: { orderBy: { group_code: "asc" } } } satisfies Prisma.ClassSessionInclude;
type Entry = Prisma.ClassSessionGetPayload<{ include: typeof include }>;

export function formatClass(entry: Entry): ClassRow {
  return {
    id: entry.id, subject_id: entry.subject_id, subject: entry.subject.name,
    date: entry.date, kind: entry.kind === "P" ? "P" : "V",
    start_at: Number(entry.start_at), end_at: Number(entry.end_at),
    room: entry.room, cancelled: entry.cancelled,
    groups: entry.groups.map((group) => group.group_code).join(", "),
  };
}

export function attendanceStatus(session: { cancelled: number; end_at: bigint },
  entry: { status: string | null; tracked: number; guest?: number; linked_class_id?: number | null }) {
  if (session.cancelled) return "cancelled";
  // The student's own class, attended in another group's slot of the same week.
  if (!entry.guest && entry.linked_class_id) return "elsewhere";
  if (entry.status) return entry.status;
  if (session.end_at > BigInt(Date.now())) return "scheduled";
  return entry.tracked ? "absent" : "unrecorded";
}

export async function studentSchedule(id: number, from: string, to: string) {
  const entries = await prisma.attendance.findMany({
    where: { student_id: id, session: { date: { gte: from, lte: to } } },
    include: { session: { include } },
    orderBy: [{ session: { start_at: "asc" } }, { session: { subject: { name: "asc" } } }],
  });
  return entries.map((entry) => ({
    ...formatClass(entry.session), status: attendanceStatus(entry.session, entry), guest: Boolean(entry.guest),
  }));
}

export async function classSchedule(from: string, to: string, group: string, subject?: number) {
  const entries = await prisma.classSession.findMany({
    where: {
      date: { gte: from, lte: to }, subject_id: subject,
      ...(group && { groups: { some: { group_code: group } } }),
    },
    include,
    orderBy: [{ start_at: "asc" }, { subject: { name: "asc" } }],
  });
  return entries.map(formatClass);
}

export async function attachClassMembers(tx: Transaction, filter: Prisma.Sql, now: number) {
  await tx.$executeRaw`INSERT OR IGNORE INTO attendance (class_id, student_id, tracked, group_code)
    SELECT class_id, student_id, start_at >= ${now}, group_code FROM class_members WHERE ${filter}`;
}

export async function canModerate(tx: Transaction, userId: number, subjectId: number, year: string) {
  const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role === "admin") return true;
  return user?.role === "moderator" && Boolean(await tx.teachingAssignment.findUnique({
    where: { user_id_subject_id_academic_year: { user_id: userId, subject_id: subjectId, academic_year: year } },
  }));
}
