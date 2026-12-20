import { all, get, run } from "./db.ts";
import { validDate } from "./dates.ts";

export const statusSql = `CASE
  WHEN c.cancelled = 1 THEN 'cancelled'
  WHEN a.status IS NOT NULL THEN a.status
  WHEN c.end_at > ? THEN 'scheduled'
  WHEN a.tracked = 1 THEN 'absent'
  ELSE 'unrecorded' END`;

export function assignClass(classId: number, now: number) {
  run(`INSERT OR IGNORE INTO attendance (class_id, student_id, tracked, group_code)
    SELECT class_id, student_id, start_at >= ?, group_code FROM class_members WHERE class_id = ?`, now, classId);
}

export function assignStudent(studentId: number, now: number, futureOnly = false) {
  run(`INSERT OR IGNORE INTO attendance (class_id, student_id, tracked, group_code)
    SELECT class_id, student_id, start_at >= ?, group_code FROM class_members
    WHERE student_id = ? AND (? = 0 OR start_at > ?)`, now, studentId, Number(futureOnly), now);
}

export function moveStudent(studentId: number, groupCode: string, now: number) {
  run(`DELETE FROM attendance WHERE student_id = ? AND class_id IN
    (SELECT id FROM classes WHERE start_at > ?)`, studentId, now);
  run("UPDATE users SET group_code = ? WHERE id = ?", groupCode, studentId);
  assignStudent(studentId, now, true);
}

export type ClassRow = {
  id: number; subject: string; subject_id: number; kind: "P" | "V"; date: string;
  start_at: number; end_at: number; room: string; cancelled: number; groups: string;
  status?: string;
};

const groupsSql = `(SELECT group_concat(group_code, ', ')
  FROM class_groups WHERE class_id = c.id) AS groups`;

export function studentSchedule(id: number, from: string, to: string) {
  return all<ClassRow>(`SELECT c.*, s.name AS subject, ${groupsSql}, ${statusSql} AS status
    FROM attendance a JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = c.subject_id
    WHERE a.student_id = ? AND c.date BETWEEN ? AND ? ORDER BY c.start_at, s.name`, Date.now(), id, from, to);
}

export function classSchedule(from: string, to: string, group: string, subject?: number) {
  return all<ClassRow>(`SELECT c.*, s.name AS subject, ${groupsSql}
    FROM classes c JOIN subjects s ON s.id = c.subject_id
    WHERE c.date BETWEEN ? AND ?
    AND (? = '' OR EXISTS (SELECT 1 FROM class_groups WHERE class_id = c.id AND group_code = ?))
    AND (? IS NULL OR c.subject_id = ?) ORDER BY c.start_at, s.name`,
  from, to, group, group, subject ?? null, subject ?? null);
}

export function dateRange(from: string, to: string) {
  return validDate(from) && validDate(to) && from <= to &&
    Date.parse(to) - Date.parse(from) <= 366 * 86_400_000;
}

export function classConflicts(id: number, start: number, end: number, groups: string[]) {
  return groups.some((group) => get(`SELECT c.id FROM classes c JOIN class_groups g ON g.class_id = c.id
    WHERE g.group_code = ? AND c.id != ? AND c.cancelled = 0 AND c.start_at < ? AND c.end_at > ?`,
  group, id, end, start));
}
