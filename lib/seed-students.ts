import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { db, all, get, run } from "./db.ts";
import { databasePath } from "./database-path.ts";
import { matchingGroups, surnameKey } from "./groups.ts";
import { seedCsv, type readSeedStudents } from "./seed-data.ts";
import { readSnapshot } from "./snapshot.ts";

type Program = "ISiT" | "MiO";
type Student = {
  id: number;
  username: string;
  last_name: string;
  program: Program | null;
};
type Course = Student & { subject_id: number; study_year: number };
const collator = new Intl.Collator("sr-Cyrl");
const byCode = (a: string, b: string) =>
  a.localeCompare(b, "sr", { numeric: true });

// Called inside the demo seeder's transaction. Never changes a past attendance snapshot.
export function seedStudents(
  data: ReturnType<typeof readSeedStudents>,
  credential: string,
  year: string,
) {
  const now = Date.now();
  const subjects = new Map(
    all<{ id: number; name: string }>("SELECT id, name FROM subjects").map(
      (row) => [row.name, row.id],
    ),
  );
  const students = new Map<string, Student>();
  let created = 0;
  for (const row of data.students) {
    const existing = get<{ id: number; role: string; program: Program | null }>(
      "SELECT id, role, program FROM users WHERE username = ?",
      row.broj_indeksa,
    );
    if (existing && existing.role !== "student")
      throw new Error(`Indeks ${row.broj_indeksa} pripada nalogu druge uloge.`);
    if (!existing) {
      run(
        `INSERT INTO users (username, first_name, last_name, email, role, program, credential, activated)
        VALUES (?, ?, ?, ?, 'student', ?, ?, 1)`,
        row.broj_indeksa,
        row.ime,
        row.prezime,
        row.email,
        row.smer || null,
        credential,
      );
      created += 1;
    } else if (!existing.program && row.smer) {
      run("UPDATE users SET program = ? WHERE id = ?", row.smer, existing.id);
    }
    const student = get<Student>(
      "SELECT id, username, last_name, program FROM users WHERE username = ?",
      row.broj_indeksa,
    )!;
    students.set(row.broj_indeksa, student);
  }
  for (const row of data.plan) {
    const subjectId = subjects.get(row.subject);
    if (!subjectId) throw new Error(`Predmet nije u bazi: ${row.subject}.`);
    run(
      "INSERT OR IGNORE INTO subject_study_years VALUES (?, ?, ?)",
      subjectId,
      row.program,
      row.studyYear,
    );
  }
  for (const row of data.enrollments) {
    const student = students.get(row.username);
    const subjectId = subjects.get(row.subject);
    if (!student || !subjectId)
      throw new Error(`Upis nije moguć: ${row.username}, ${row.subject}.`);
    run(
      "INSERT OR IGNORE INTO enrollments (student_id, subject_id, academic_year, source) VALUES (?, ?, ?, ?)",
      student.id,
      subjectId,
      row.academicYear,
      row.source,
    );
  }
  const imported = [...students.values()];
  db.exec("CREATE TEMP TABLE seed_student_ids (id INTEGER PRIMARY KEY)");
  for (const student of imported)
    run("INSERT INTO seed_student_ids VALUES (?)", student.id);
  const current = all<Student & { subject_id: number; subject: string }>(
    `SELECT u.id, u.username, u.last_name, u.program,
    e.subject_id, s.name AS subject FROM enrollments e JOIN seed_student_ids i ON i.id = e.student_id
    JOIN users u ON u.id = e.student_id JOIN subjects s ON s.id = e.subject_id WHERE e.academic_year = ?`,
    year,
  );
  const years = all<{
    subject_id: number;
    program: Program;
    study_year: number;
  }>("SELECT * FROM subject_study_years");
  const mapping = new Map<string, Set<number>>();
  for (const item of years) {
    const key = `${item.subject_id}:${item.program}`;
    const values = mapping.get(key) ?? new Set<number>();
    values.add(item.study_year);
    mapping.set(key, values);
  }
  const resolved: Course[] = [];
  const unresolved: Record<string, unknown>[] = [];
  for (const item of current) {
    const options = item.program
      ? [...(mapping.get(`${item.subject_id}:${item.program}`) ?? [])]
      : [];
    if (!item.program || options.length !== 1) {
      unresolved.push({
        broj_indeksa: item.username,
        predmet: item.subject,
        skolska_godina: year,
        razlog: !item.program
          ? "Nedostaje smer u CSV-u"
          : options.length
            ? "Više mogućih godina predmeta"
            : "Nema godine predmeta u nastavnom planu za smer",
      });
      continue;
    }
    resolved.push({ ...item, study_year: options[0] });
  }

  // A student gets only groups that the subject's FON timetable already lists for that class type.
  const offered = new Map<
    string,
    { code: string; year: number; program: string }[]
  >();
  for (const row of all<{
    subject_id: number;
    kind: string;
    code: string;
    year: number;
    program: string;
  }>(
    `SELECT DISTINCT
    c.subject_id, c.kind, g.code, g.year, g.program FROM classes c JOIN class_groups cg ON cg.class_id = c.id
    JOIN groups g ON g.code = cg.group_code WHERE c.academic_year = ? AND c.cancelled = 0`,
    year,
  )) {
    const key = `${row.subject_id}:${row.kind}`;
    offered.set(key, [...(offered.get(key) ?? []), row]);
  }
  const ranges = readSnapshot().groups;
  const assign = (item: Course, kind: string, group: string) =>
    run(
      `INSERT OR IGNORE INTO enrollment_groups
    VALUES (?, ?, ?, ?, ?)`,
      item.id,
      item.subject_id,
      year,
      kind,
      group,
    );
  const bySurname = (a: Student, b: Student) =>
    collator.compare(surnameKey(a.last_name), surnameKey(b.last_name)) ||
    a.username.localeCompare(b.username);
  const spread = <T>(
    members: T[],
    groups: string[],
    put: (member: T, group: string) => void,
  ) =>
    members.forEach((member, index) =>
      put(member, groups[Math.floor((index * groups.length) / members.length)]),
    );

  // Each student gets one home group per study year: the official FON surname range, or for module
  // years (no known members) an equal surname split of everyone in that year and program.
  const yearGroups = new Map<string, Set<string>>();
  for (const rows of offered.values())
    for (const group of rows) {
      const key = `${group.year}:${group.program}`;
      yearGroups.set(key, (yearGroups.get(key) ?? new Set()).add(group.code));
    }
  const home = new Map<string, string>();
  const cohorts = new Map<string, Map<number, Student>>();
  for (const item of resolved) {
    const key = `${item.study_year}:${item.program}`;
    const codes = yearGroups.get(key);
    if (!codes || home.has(`${item.id}:${key}`)) continue;
    const official = matchingGroups(
      ranges,
      item.study_year,
      item.program!,
      item.program!,
      item.last_name,
    ).filter((code) => codes.has(code));
    if (official.length === 1) {
      home.set(`${item.id}:${key}`, official[0]);
      continue;
    }
    cohorts.set(key, (cohorts.get(key) ?? new Map()).set(item.id, item));
  }
  for (const [key, members] of cohorts) {
    spread(
      [...members.values()].sort(bySurname),
      [...yearGroups.get(key)!].sort(byCode),
      (student, group) => home.set(`${student.id}:${key}`, group),
    );
  }

  const split = new Map<
    string,
    { kind: string; groups: string[]; students: Course[] }
  >();
  for (const item of resolved)
    for (const kind of ["P", "V"]) {
      const listed = offered.get(`${item.subject_id}:${kind}`) ?? [];
      const own = listed.filter(
        (group) =>
          group.program === item.program && group.year === item.study_year,
      );
      const program = listed.filter((group) => group.program === item.program);
      const groups = [
        ...new Set(
          (own.length ? own : program.length ? program : listed).map(
            (group) => group.code,
          ),
        ),
      ].sort(byCode);
      if (!groups.length) continue;
      const mine = home.get(`${item.id}:${item.study_year}:${item.program}`);
      if (mine && groups.includes(mine)) {
        assign(item, kind, mine);
        continue;
      }
      // The subject does not list the student's home group: split such students across its groups.
      const key = `${item.subject_id}:${kind}:${groups.join(",")}`;
      const bucket = split.get(key) ?? { kind, groups, students: [] };
      bucket.students.push(item);
      split.set(key, bucket);
    }
  for (const { kind, groups, students: members } of split.values()) {
    spread(members.sort(bySurname), groups, (item, group) =>
      assign(item, kind, group),
    );
  }
  // Refresh only empty future snapshots; do not discard present/absent statuses or audit history.
  run(
    `DELETE FROM attendance WHERE student_id IN (SELECT id FROM seed_student_ids)
    AND status IS NULL AND class_id IN (SELECT id FROM classes WHERE academic_year = ? AND start_at > ?)
    AND NOT EXISTS (SELECT 1 FROM attendance_changes h WHERE h.class_id = attendance.class_id AND h.student_id = attendance.student_id)`,
    year,
    now,
  );
  run(
    `INSERT OR IGNORE INTO attendance (class_id, student_id, group_code)
    SELECT cm.class_id, cm.student_id, cm.group_code FROM class_members cm JOIN seed_student_ids i ON i.id = cm.student_id
    JOIN classes c ON c.id = cm.class_id WHERE c.academic_year = ?`,
    year,
  );
  const groups = get<{ n: number }>(
    `SELECT count(*) AS n FROM enrollment_groups eg JOIN seed_student_ids i ON i.id = eg.student_id
    WHERE eg.academic_year = ?`,
    year,
  )!.n;
  db.exec("DROP TABLE seed_student_ids");
  return {
    created,
    total: imported.length,
    enrollmentRows: data.enrollments.length,
    groups,
    unresolved,
  };
}

export function writeStudentSeedReport(rows: Record<string, unknown>[]) {
  const directory = join(dirname(databasePath), "seed-reports");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, `studenti-grupe-${Date.now()}.csv`);
  writeFileSync(
    path,
    seedCsv(["broj_indeksa", "predmet", "skolska_godina", "razlog"], rows),
    { mode: 0o600, flag: "wx" },
  );
  return path;
}
