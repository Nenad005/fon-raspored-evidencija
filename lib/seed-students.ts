import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { db, all, get, run } from "./db.ts";
import { databasePath } from "./database-path.ts";
import { balancedListeningRanges, listeningGroupFor, type ListeningRange } from "./listening-groups.ts";
import { seedCsv, type readSeedStudents } from "./seed-data.ts";

type Program = "ISiT" | "MiO";
type Student = { id: number; username: string; last_name: string; program: Program | null };

// Called inside the demo seeder's transaction. Never changes a past attendance snapshot.
export function seedStudents(data: ReturnType<typeof readSeedStudents>, credential: string, year: string) {
  const now = Date.now();
  const subjects = new Map(all<{ id: number; name: string }>("SELECT id, name FROM subjects").map((row) => [row.name, row.id]));
  const students = new Map<string, Student>();
  let created = 0;
  for (const row of data.students) {
    const existing = get<{ id: number; role: string; program: Program | null }>("SELECT id, role, program FROM users WHERE username = ?", row.broj_indeksa);
    if (existing && existing.role !== "student") throw new Error(`Indeks ${row.broj_indeksa} pripada nalogu druge uloge.`);
    if (!existing) {
      run(`INSERT INTO users (username, first_name, last_name, email, role, program, credential, activated)
        VALUES (?, ?, ?, ?, 'student', ?, ?, 1)`, row.broj_indeksa, row.ime, row.prezime, row.email, row.smer || null, credential);
      created += 1;
    } else if (!existing.program && row.smer) {
      run("UPDATE users SET program = ? WHERE id = ?", row.smer, existing.id);
    }
    const student = get<Student>("SELECT id, username, last_name, program FROM users WHERE username = ?", row.broj_indeksa)!;
    students.set(row.broj_indeksa, student);
  }
  for (const row of data.plan) {
    const subjectId = subjects.get(row.subject);
    if (!subjectId) throw new Error(`Predmet nije u bazi: ${row.subject}.`);
    run("INSERT OR IGNORE INTO subject_study_years VALUES (?, ?, ?)", subjectId, row.program, row.studyYear);
  }
  for (const row of data.enrollments) {
    const student = students.get(row.username);
    const subjectId = subjects.get(row.subject);
    if (!student || !subjectId) throw new Error(`Upis nije moguć: ${row.username}, ${row.subject}.`);
    run("INSERT OR IGNORE INTO enrollments (student_id, subject_id, academic_year, source) VALUES (?, ?, ?, ?)",
      student.id, subjectId, row.academicYear, row.source);
  }
  const imported = [...students.values()];
  db.exec("CREATE TEMP TABLE seed_student_ids (id INTEGER PRIMARY KEY)");
  for (const student of imported) run("INSERT INTO seed_student_ids VALUES (?)", student.id);
  const current = all<Student & { subject_id: number; subject: string }>(`SELECT u.id, u.username, u.last_name, u.program,
    e.subject_id, s.name AS subject FROM enrollments e JOIN seed_student_ids i ON i.id = e.student_id
    JOIN users u ON u.id = e.student_id JOIN subjects s ON s.id = e.subject_id WHERE e.academic_year = ?`, year);
  const years = all<{ subject_id: number; program: Program; study_year: number }>("SELECT * FROM subject_study_years");
  const mapping = new Map<string, Set<number>>();
  for (const item of years) {
    const key = `${item.subject_id}:${item.program}`;
    const values = mapping.get(key) ?? new Set<number>();
    values.add(item.study_year); mapping.set(key, values);
  }
  const cohorts = new Map<string, Map<number, Student>>();
  const resolved: (Student & { subject_id: number; study_year: number })[] = [];
  const unresolved: Record<string, unknown>[] = [];
  for (const item of current) {
    const options = item.program ? [...mapping.get(`${item.subject_id}:${item.program}`) ?? []] : [];
    if (!item.program || options.length !== 1) {
      unresolved.push({ broj_indeksa: item.username, predmet: item.subject, skolska_godina: year,
        razlog: !item.program ? "Nedostaje smer u CSV-u" : options.length ? "Više mogućih godina predmeta" : "Nema godine predmeta u nastavnom planu za smer" });
      continue;
    }
    const studyYear = options[0];
    const key = `${studyYear}:${item.program}`;
    const members = cohorts.get(key) ?? new Map<number, Student>();
    members.set(item.id, item); cohorts.set(key, members);
    resolved.push({ ...item, study_year: studyYear });
  }
  for (const [key, members] of cohorts) {
    const [studyYearText, programText] = key.split(":");
    const studyYear = Number(studyYearText), program = programText as Program;
    let ranges = all<ListeningRange>(`SELECT group_code, lower_prefix, upper_prefix FROM listening_group_ranges
      WHERE academic_year = ? AND study_year = ? AND program = ? ORDER BY group_code`, year, studyYear, program);
    if (!ranges.length) {
      ranges = balancedListeningRanges([...members.values()].map((student) => student.last_name), studyYear, program);
      for (const range of ranges) {
        const group = get<{ year: number; program: string; module: string | null }>("SELECT year, program, module FROM groups WHERE code = ?", range.group_code);
        if (group && (group.year !== studyYear || group.program !== program || group.module !== null)) {
          throw new Error(`Oznaka ${range.group_code} već pripada drugoj vrsti grupe.`);
        }
        run("INSERT OR IGNORE INTO groups (code, year, program, module) VALUES (?, ?, ?, NULL)", range.group_code, studyYear, program);
        run("INSERT INTO listening_group_ranges VALUES (?, ?, ?, ?, ?, ?)",
          year, studyYear, program, range.group_code, range.lower_prefix, range.upper_prefix);
      }
    }
    for (const student of members.values()) {
      const group = listeningGroupFor(student.last_name, ranges);
      if (!group) throw new Error(`Nema opsega prezimena za ${student.username}.`);
      run("INSERT OR IGNORE INTO student_year_groups VALUES (?, ?, ?, ?)", student.id, year, studyYear, group);
    }
  }
  const assigned = all<{ student_id: number; study_year: number; group_code: string }>(
    "SELECT student_id, study_year, group_code FROM student_year_groups WHERE academic_year = ?", year);
  const groupByYear = new Map(assigned.map((row) => [`${row.student_id}:${row.study_year}`, row.group_code]));
  for (const item of resolved) {
    const group = groupByYear.get(`${item.id}:${item.study_year}`)!;
    for (const kind of ["P", "V"]) run(`INSERT INTO enrollment_groups VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(student_id, subject_id, academic_year, kind) DO UPDATE SET group_code = excluded.group_code`,
    item.id, item.subject_id, year, kind, group);
  }
  for (const student of imported) {
    const main = assigned.filter((row) => row.student_id === student.id).sort((a, b) => b.study_year - a.study_year)[0];
    if (main) run("UPDATE users SET group_code = ? WHERE id = ?", main.group_code, student.id);
  }
  // Attach module-free cohorts to one existing two-hour block per subject/type.
  // Add memberships only to future instances; original groups and historical instances remain intact.
  const courseCohorts = new Map<string, typeof resolved[number]>();
  for (const row of resolved) courseCohorts.set(`${row.subject_id}:${row.study_year}:${row.program}`, row);
  for (const row of courseCohorts.values()) {
    const codes = all<{ group_code: string }>(`SELECT group_code FROM listening_group_ranges
      WHERE academic_year = ? AND study_year = ? AND program = ? ORDER BY group_code`, year, row.study_year, row.program!);
    for (const kind of ["P", "V"]) {
      const slots = all<{ id: number }>(`SELECT DISTINCT w.id FROM weekly_slots w
        JOIN weekly_slot_groups wg ON wg.slot_id = w.id JOIN groups g ON g.code = wg.group_code
        WHERE w.subject_id = ? AND w.academic_year = ? AND w.kind = ? AND w.active = 1
          AND g.program = ? AND g.year = ? AND g.code NOT LIKE 'G%'
          AND EXISTS (SELECT 1 FROM classes c WHERE c.weekly_slot_id = w.id AND c.start_at > ? AND c.cancelled = 0)
        ORDER BY w.weekday, w.start_time, w.room, w.id`, row.subject_id, year, kind, row.program!, row.study_year, now);
      if (!slots.length) continue;
      for (const [index, code] of codes.entries()) {
        if (get(`SELECT 1 FROM class_groups cg JOIN classes c ON c.id = cg.class_id
          WHERE cg.group_code = ? AND c.subject_id = ? AND c.academic_year = ? AND c.kind = ? AND c.start_at > ? LIMIT 1`,
        code.group_code, row.subject_id, year, kind, now)) continue;
        const slot = slots[index % slots.length];
        run("INSERT OR IGNORE INTO weekly_slot_groups VALUES (?, ?)", slot.id, code.group_code);
        run(`INSERT OR IGNORE INTO class_groups (class_id, group_code)
          SELECT id, ? FROM classes WHERE weekly_slot_id = ? AND start_at > ? AND cancelled = 0`,
        code.group_code, slot.id, now);
      }
    }
  }
  // Refresh only empty future snapshots; do not discard present/absent statuses or audit history.
  run(`DELETE FROM attendance WHERE student_id IN (SELECT id FROM seed_student_ids)
    AND status IS NULL AND class_id IN (SELECT id FROM classes WHERE academic_year = ? AND start_at > ?)
    AND NOT EXISTS (SELECT 1 FROM attendance_changes h WHERE h.class_id = attendance.class_id AND h.student_id = attendance.student_id)`, year, now);
  run(`INSERT OR IGNORE INTO attendance (class_id, student_id, tracked, group_code)
    SELECT cm.class_id, cm.student_id, 1, cm.group_code FROM class_members cm JOIN seed_student_ids i ON i.id = cm.student_id
    JOIN classes c ON c.id = cm.class_id WHERE c.academic_year = ? AND cm.start_at > ?`, year, now);
  db.exec("DROP TABLE seed_student_ids");
  return { created, total: imported.length, enrollmentRows: data.enrollments.length,
    groups: assigned.filter((row) => imported.some((student) => student.id === row.student_id)).length, unresolved };
}

export function writeStudentSeedReport(rows: Record<string, unknown>[]) {
  const directory = join(dirname(databasePath), "seed-reports");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, `studenti-grupe-${Date.now()}.csv`);
  writeFileSync(path, seedCsv(["broj_indeksa", "predmet", "skolska_godina", "razlog"], rows), { mode: 0o600, flag: "wx" });
  return path;
}
