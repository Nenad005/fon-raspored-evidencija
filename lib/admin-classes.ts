import { z } from "zod";
import { get, run, transaction } from "./db.ts";
import { academicYear, instant, validDate } from "./dates.ts";
import { fail } from "./http.ts";
import { assignClass, classConflicts } from "./schedule.ts";

export const classFields = z.object({
  subjectId: z.number().int().positive(),
  groups: z.array(z.string().trim().min(1).max(10)).min(1).max(65),
  kind: z.enum(["P", "V"]),
  date: z.string().refine(validDate),
  start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  room: z.string().trim().min(1).max(100),
});

export function saveClass(fields: z.infer<typeof classFields>, id?: number) {
  return transaction(() => {
    const now = Date.now();
    const start = instant(fields.date, fields.start), end = instant(fields.date, fields.end);
    const groups = [...new Set(fields.groups)];
    if (start <= now || end <= start) return fail(400, "Unesi budući termin sa ispravnim vremenom početka i kraja.");
    if (!get("SELECT 1 FROM subjects WHERE id = ?", fields.subjectId) ||
      groups.some((group) => !get("SELECT 1 FROM groups WHERE code = ?", group))) {
      return fail(400, "Izaberi postojeći predmet i grupe.");
    }
    if (get("SELECT 1 FROM non_teaching_days WHERE date = ?", fields.date)) {
      return fail(409, "Datum je označen kao nenastavni dan.");
    }
    if (id !== undefined) {
      const previous = get<{ start_at: number; cancelled: number }>("SELECT * FROM classes WHERE id = ?", id);
      if (!previous) return fail(404, "Čas nije pronađen.");
      if (previous.start_at <= now || previous.cancelled) return fail(409, "Mogu se menjati samo aktivni budući časovi.");
    }
    if (classConflicts(id ?? 0, start, end, groups)) return fail(409, "Termin se preklapa sa rasporedom neke od grupa.");
    const values = [fields.subjectId, academicYear(fields.date), fields.kind, fields.date, start, end, fields.room];
    let classId: number;
    if (id === undefined) {
      const result = run(`INSERT INTO classes (subject_id, academic_year, kind, date, start_at, end_at, room)
        VALUES (?, ?, ?, ?, ?, ?, ?)`, ...values);
      classId = Number(result.lastInsertRowid);
    } else {
      run(`UPDATE classes SET subject_id = ?, academic_year = ?, kind = ?, date = ?, start_at = ?, end_at = ?, room = ?
        WHERE id = ?`, ...values, id);
      run("DELETE FROM class_groups WHERE class_id = ?", id);
      run("DELETE FROM attendance WHERE class_id = ?", id);
      classId = id;
    }
    for (const group of groups) run("INSERT INTO class_groups VALUES (?, ?)", classId, group);
    assignClass(classId, now);
    return { id: classId };
  });
}
