import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { compareSync } from "bcryptjs";
import { balancedListeningRanges, listeningGroupFor } from "../lib/listening-groups.ts";
import { winter } from "../lib/dates.ts";

test("rasponi su približno uravnoteženi, bez razdvajanja istog početnog slova", () => {
  const surnames = [...Array(100).fill("Aleksić"), ...Array(100).fill("Marković"), ...Array(100).fill("Petrović")];
  const ranges = balancedListeningRanges(surnames, 2, "ISiT");
  assert.equal(ranges.length, 3);
  assert.equal(new Set(surnames.map((surname) => listeningGroupFor(surname, ranges))).size, 3);
  assert.equal(listeningGroupFor("Марковић", ranges), listeningGroupFor("Marković", ranges));
  assert.equal(listeningGroupFor("Милошевић", ranges), listeningGroupFor("Marković", ranges));
  assert.equal(balancedListeningRanges(Array(400).fill("Marković"), 3, "MiO").length, 1);
});

test("student dobija grupe po godinama predmeta, bez modula i bez menjanja istorije", { timeout: 60_000 }, () => {
  const directory = mkdtempSync(join(tmpdir(), "fon-student-groups-"));
  const data = join(directory, "data");
  mkdirSync(data);
  const students = Array.from({ length: 201 }, (_, index) =>
    `2024/${String(index + 1).padStart(4, "0")},Student,${index < 100 ? "Aleksić" : "Marković"},ISiT,IGNORISAN MODUL,4`);
  students.push("2024/9999,Nepoznat,Petrović,,,", "2020/0001,Stari,Petrović,ISiT,,4", "2024/0000,MiO,Petrović,MiO,,1");
  writeFileSync(join(data, "studenti.csv"), "broj_indeksa,ime,prezime,smer,modul,godina_studija\n" + students.join("\n") + "\n");
  writeFileSync(join(data, "nastavnici.csv"), "id_nastavnika,ime,prezime,sifra_katedre,email,zvanje\n");
  writeFileSync(join(data, "moderatori.csv"), "id_nastavnika,sifra_predmeta,skolska_godina\n");
  writeFileSync(join(data, "predmeti.csv"), `sifra_predmeta,naziv_u_rasporedu
FIRST,Ekonomija
SECOND,Teorija verovatnoće
THIRD,Projektovanje softvera
`);
  writeFileSync(join(data, "nastavni_plan.csv"), `program,godina_studija,sifra_predmeta,modul
ISiT,1,FIRST,
MiO,1,FIRST,
ISiT,2,SECOND,NE KORISTITI
ISiT,3,THIRD,NE KORISTITI
`);
  const enrollments: string[] = [];
  for (let index = 1; index <= 201; index += 1) for (const course of ["FIRST", "SECOND", "THIRD"]) {
    enrollments.push(`2024/${String(index).padStart(4, "0")},${course},${winter.year},Test upis`);
  }
  for (const course of ["FIRST", "SECOND", "THIRD"]) enrollments.push(`2024/9999,${course},${winter.year},Test upis`);
  enrollments.push("2020/0001,FIRST,2025/26,Istorijski upis", `2024/0000,FIRST,${winter.year},Test upis`);
  writeFileSync(join(data, "upisani_predmeti.csv"), "broj_indeksa,sifra_predmeta,skolska_godina,izvor\n" + enrollments.join("\n") + "\n");
  const env = { ...process.env, APP_DB: join(directory, "test.sqlite"), SEED_DATA_DIR: data,
    SEED_ACADEMIC_YEAR: winter.year, SEED_ASSIGNMENTS_REPORT: "" };
  const seed = (...args: string[]) => execFileSync(process.execPath, ["scripts/seed.ts", ...args], { env, stdio: "pipe" });
  let db: DatabaseSync | undefined;
  try {
    seed();
    db = new DatabaseSync(env.APP_DB);
    const courses = ["Ekonomija", "Teorija verovatnoće", "Projektovanje softvera"];
    for (const [index, name] of courses.entries()) {
      const subject = Number(db.prepare("SELECT id FROM subjects WHERE name = ?").get(name)?.id);
      db.prepare("UPDATE weekly_slots SET active = 0 WHERE subject_id = ?").run(subject);
      for (const [kindIndex, kind] of ["P", "V"].entries()) {
        const code = ["A1", "B1", "C1"][index];
        const slot = Number(db.prepare(`INSERT INTO weekly_slots
          (subject_id, academic_year, kind, weekday, start_time, duration, room, date_from, date_to)
          VALUES (?, ?, ?, 1, '10:15', 105, 'Test', ?, ?) RETURNING id`).get(subject, winter.year, kind, winter.from, winter.to)?.id);
        db.prepare("INSERT INTO weekly_slot_groups VALUES (?, ?)").run(slot, code);
        const start = Date.now() + (2 + index * 2) * 86_400_000 + kindIndex * 3_600_000;
        const session = Number(db.prepare(`INSERT INTO classes (subject_id, academic_year, kind, date, start_at, end_at, room, weekly_slot_id)
          VALUES (?, ?, ?, '2026-12-23', ?, ?, 'Test', ?) RETURNING id`).get(subject, winter.year, kind, start, start + 6_300_000, slot)?.id);
        db.prepare("INSERT INTO class_groups VALUES (?, ?)").run(session, code);
      }
    }
    seed("--test-passwords");
    assert.equal(db.prepare("SELECT count(*) AS n FROM users WHERE role = 'student'").get()?.n, 205);
    const student = Number(db.prepare("SELECT id FROM users WHERE username = '2024/0001'").get()?.id);
    const assigned = db.prepare("SELECT study_year, group_code FROM student_year_groups WHERE student_id = ? ORDER BY study_year").all(student);
    assert.deepEqual(assigned.map((row) => row.study_year), [1, 2, 3]);
    assert.deepEqual(assigned.map((row) => row.group_code), ["G1I1", "G2I1", "G3I1"]);
    assert.equal(db.prepare("SELECT group_code FROM users WHERE id = ?").get(student)?.group_code, "G3I1");
    assert.equal(db.prepare("SELECT count(*) AS n FROM enrollment_groups WHERE student_id = ?").get(student)?.n, 6);
    assert.equal(db.prepare("SELECT count(*) AS n FROM attendance WHERE student_id = ?").get(student)?.n, 6);
    const sizes = db.prepare(`SELECT syg.study_year, syg.group_code, count(*) AS n FROM student_year_groups syg JOIN users u ON u.id = syg.student_id
      WHERE u.program = 'ISiT' GROUP BY syg.study_year, syg.group_code ORDER BY syg.study_year, syg.group_code`).all();
    assert.deepEqual(sizes.map((row) => row.n), [100, 101, 100, 101, 100, 101]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM groups WHERE code LIKE 'G%' AND module IS NOT NULL").get()?.n, 0);
    assert.equal(db.prepare(`SELECT count(*) AS n FROM student_year_groups g JOIN users u ON u.id = g.student_id
      WHERE u.username = '2024/9999'`).get()?.n, 0);
    assert.equal(db.prepare(`SELECT count(*) AS n FROM student_year_groups g JOIN users u ON u.id = g.student_id
      WHERE u.username = '2020/0001'`).get()?.n, 0);
    assert.equal(db.prepare(`SELECT g.group_code FROM student_year_groups g JOIN users u ON u.id = g.student_id
      WHERE u.username = '2024/0000'`).get()?.group_code, "G1M1");
    assert.equal(db.prepare(`SELECT count(*) AS n FROM enrollments e JOIN users u ON u.id = e.student_id
      WHERE u.username = '2020/0001' AND e.academic_year = '2025/26'`).get()?.n, 1);
    assert(compareSync("student", String(db.prepare("SELECT credential FROM users WHERE id = ?").get(student)?.credential)));
    const old = Number(db.prepare(`SELECT id FROM classes WHERE kind = 'V' AND start_at < ?
      AND subject_id = (SELECT id FROM subjects WHERE name = 'Projektovanje softvera') LIMIT 1`).get(Date.now())?.id);
    assert(old);
    db.prepare("INSERT INTO attendance (class_id, student_id, tracked, status, group_code) VALUES (?, ?, 1, 'present', 'C1')").run(old, student);
    db.prepare(`INSERT INTO attendance_changes (class_id, student_id, previous, status, reason, changed_by, changed_at)
      VALUES (?, ?, 'absent', 'present', 'Istorija', (SELECT id FROM users WHERE username = 'moderator'), ?)`).run(old, student, Date.now());
    const history = db.prepare("SELECT * FROM attendance WHERE class_id = ? AND student_id = ?").get(old, student);
    const audit = db.prepare("SELECT * FROM attendance_changes WHERE class_id = ? AND student_id = ?").all(old, student);
    db.prepare("UPDATE student_year_groups SET group_code = 'G1I2' WHERE student_id = ? AND study_year = 1").run(student);
    const ranges = db.prepare("SELECT * FROM listening_group_ranges ORDER BY group_code").all();
    seed("--test-passwords");
    assert.deepEqual(db.prepare("SELECT * FROM attendance WHERE class_id = ? AND student_id = ?").get(old, student), history);
    assert.deepEqual(db.prepare("SELECT * FROM attendance_changes WHERE class_id = ? AND student_id = ?").all(old, student), audit);
    assert.deepEqual(db.prepare("SELECT * FROM listening_group_ranges ORDER BY group_code").all(), ranges);
    assert.equal(db.prepare("SELECT group_code FROM student_year_groups WHERE student_id = ? AND study_year = 1").get(student)?.group_code, "G1I2");
    assert.equal(db.prepare(`SELECT group_code FROM enrollment_groups WHERE student_id = ? AND subject_id =
      (SELECT id FROM subjects WHERE name = 'Ekonomija') AND kind = 'P'`).get(student)?.group_code, "G1I2");
    assert.equal(db.prepare("SELECT count(*) AS n FROM student_year_groups WHERE student_id = ?").get(student)?.n, 3);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
