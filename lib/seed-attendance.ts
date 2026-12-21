import { all, db, run } from "./db.ts";

// Demo seed only: fills every finished, still-empty class with a random status. Attendance is higher in the
// first and last two weeks of a semester. "Osnove kvaliteta" requires 51% and exactly 95% of its students meet it.
export const qualitySubject = "Osnove kvaliteta";
export const qualityMinimum = 51;
const qualityShare = 0.95;
const edgeDays = 14;
const day = 86_400_000;

type Row = {
  class_id: number;
  student_id: number;
  subject_id: number;
  subject: string;
  kind: string;
  date: string;
  status: string | null;
  finished: number;
  date_from: string | null;
  date_to: string | null;
};

const between = (low: number, high: number) =>
  low + Math.random() * (high - low);
const time = (date: string) => Date.parse(`${date}T12:00:00Z`);
const shuffle = <T>(items: T[]) => {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};

function edgeWeek(row: Row) {
  if (!row.date_from || !row.date_to) return false;
  const date = time(row.date);
  return (
    date < time(row.date_from) + edgeDays * day ||
    date > time(row.date_to) - edgeDays * day
  );
}

// Weighted sample without replacement (Efraimidis–Spirakis): edge weeks are twice as likely.
function pick(rows: Row[], count: number) {
  return new Set(
    rows
      .map((row) => ({
        row,
        key: Math.random() ** (1 / (edgeWeek(row) ? 2 : 1)),
      }))
      .sort((a, b) => b.key - a.key)
      .slice(0, count)
      .map((item) => item.row),
  );
}

export function seedAttendance(year: string) {
  const now = Date.now();
  run(
    `INSERT INTO subject_rules (subject_id, academic_year, minimum_percent_p, minimum_percent_v)
    SELECT id, ?, ?, ? FROM subjects WHERE name = ?
    ON CONFLICT(subject_id, academic_year) DO UPDATE SET minimum_percent_p = excluded.minimum_percent_p,
      minimum_percent_v = excluded.minimum_percent_v`,
    year,
    qualityMinimum,
    qualityMinimum,
    qualitySubject,
  );
  const rows = all<Row>(
    `SELECT a.class_id, a.student_id, c.subject_id, s.name AS subject, c.kind, c.date, a.status,
      c.end_at <= ? AS finished, tp.date_from, tp.date_to
    FROM attendance a JOIN classes c ON c.id = a.class_id JOIN subjects s ON s.id = c.subject_id
    LEFT JOIN teaching_periods tp ON tp.academic_year = c.academic_year AND tp.semester = s.semester
    WHERE c.academic_year = ? AND c.cancelled = 0 AND NOT (a.guest = 1 AND a.linked_class_id IS NOT NULL)`,
    now,
    year,
  );
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = `${row.student_id}:${row.subject_id}:${row.kind}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  // Each student has a personal habit, so the totals differ between students.
  const habit = new Map<number, number>();
  const failing = new Map<number, Set<string>>();
  const qualityKinds = new Map<number, string[]>();
  for (const row of rows) {
    if (row.subject !== qualitySubject) continue;
    const kinds = qualityKinds.get(row.student_id) ?? [];
    if (!kinds.includes(row.kind))
      qualityKinds.set(row.student_id, [...kinds, row.kind]);
  }
  const quality = [...qualityKinds.keys()];
  for (const id of shuffle(quality).slice(
    0,
    quality.length - Math.ceil(quality.length * qualityShare),
  )) {
    const kinds = shuffle([...qualityKinds.get(id)!]);
    failing.set(
      id,
      new Set(kinds.slice(0, 1 + Math.floor(Math.random() * kinds.length))),
    );
  }
  const update = db.prepare(
    "UPDATE attendance SET status = ? WHERE class_id = ? AND student_id = ?",
  );
  let present = 0,
    absent = 0;
  const set = (row: Row, status: "present" | "absent") => {
    update.run(status, row.class_id, row.student_id);
    if (status === "present") present += 1;
    else absent += 1;
  };
  for (const items of groups.values()) {
    const open = items.filter((row) => row.finished && !row.status);
    if (!open.length) continue;
    const { student_id: student, subject, kind } = items[0];
    if (subject === qualitySubject) {
      // Same denominator as the statistics: every planned class of the semester, including future ones.
      const required = Math.ceil((items.length * qualityMinimum) / 100);
      const done = items.filter((row) => row.status === "present").length;
      const fails = failing.get(student)?.has(kind) ?? false;
      const target = fails
        ? Math.min(required - 1, Math.floor(items.length * between(0.2, 0.45)))
        : Math.max(required, Math.round(items.length * between(0.65, 0.95)));
      const chosen = pick(
        open,
        Math.max(0, Math.min(open.length, target - done)),
      );
      for (const row of open) set(row, chosen.has(row) ? "present" : "absent");
      continue;
    }
    if (!habit.has(student)) habit.set(student, between(0.35, 0.9));
    for (const row of open) {
      const chance = Math.min(
        0.97,
        habit.get(student)! -
          (kind === "P" ? 0.08 : 0) +
          (edgeWeek(row) ? 0.18 : 0),
      );
      set(row, Math.random() < chance ? "present" : "absent");
    }
  }
  return { present, absent };
}
