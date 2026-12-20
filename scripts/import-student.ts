import { readFileSync } from "node:fs";
import { parse } from "csv-parse/sync";
import { get, run, transaction } from "../lib/db.ts";
import { newActivation } from "../lib/credentials.ts";
import { matchingGroups } from "../lib/groups.ts";
import { readSnapshot } from "../lib/snapshot.ts";
import { assignStudent } from "../lib/schedule.ts";

const index = process.argv[2];
if (!index) throw new Error("Upotreba: npm run db:student -- BROJ_INDEKSA [--nova-aktivacija]");

const csv = (name: string) => parse(readFileSync(`data/${name}`, "utf8"), {
  bom: true, columns: true, skip_empty_lines: true,
}) as Record<string, string>[];
const student = csv("studenti.csv").find((row) => row.broj_indeksa === index);
if (!student) throw new Error("Student nije pronađen u lokalnim podacima.");
if (!get("SELECT id FROM subjects LIMIT 1")) throw new Error("Prvo pokreni npm run db:seed.");

const current = get<{ id: number; group_code: string | null }>(
  "SELECT id, group_code FROM users WHERE username = ? AND role = 'student'", index,
);
const activation = !current || process.argv.includes("--nova-aktivacija") ? newActivation() : undefined;
const groupOptions = matchingGroups(readSnapshot().groups, Number(student.godina_studija),
  student.smer, student.modul, student.prezime);
const group = groupOptions.length === 1 ? groupOptions[0] : null;
const catalog = new Map(csv("predmeti.csv").map((row) => [row.sifra_predmeta, row.naziv_u_rasporedu]));
const enrollments = csv("upisani_predmeti.csv").filter((row) => row.broj_indeksa === index);

transaction(() => {
  if (!current) {
    run(`INSERT INTO users (username, first_name, last_name, role, group_code, credential)
      VALUES (?, ?, ?, 'student', ?, ?)`, index, student.ime, student.prezime, group, activation!.hash);
  }
  const account = get<{ id: number }>("SELECT id FROM users WHERE username = ? AND role = 'student'", index)!;
  if (current && activation) {
    run("UPDATE users SET credential = ?, activated = 0 WHERE id = ?", activation.hash, account.id);
    run("DELETE FROM auth_sessions WHERE user_id = ?", account.id);
  }
  for (const enrollment of enrollments) {
    const name = catalog.get(enrollment.sifra_predmeta);
    if (!name) throw new Error(`Nepoznata šifra predmeta: ${enrollment.sifra_predmeta}`);
    run("INSERT OR IGNORE INTO subjects (name) VALUES (?)", name);
    run(`INSERT OR IGNORE INTO enrollments (student_id, subject_id, academic_year, source)
      SELECT ?, id, ?, ? FROM subjects WHERE name = ?`,
    account.id, enrollment.skolska_godina, enrollment.izvor, name);
    if (enrollment.grupa) {
      const kinds = enrollment.tip_nastave ? [enrollment.tip_nastave] : ["P", "V"];
      for (const kind of kinds) {
        run(`INSERT INTO enrollment_groups
          SELECT ?, id, ?, ?, ? FROM subjects WHERE name = ?
          ON CONFLICT(student_id, subject_id, academic_year, kind)
          DO UPDATE SET group_code = excluded.group_code`,
        account.id, enrollment.skolska_godina, kind, enrollment.grupa, name);
      }
    }
  }
  // Reimport adds class assignments only for the current group and future sessions.
  if (current) {
    run(`DELETE FROM attendance WHERE student_id = ? AND class_id IN
      (SELECT id FROM classes WHERE start_at > ?)`, account.id, Date.now());
  }
  assignStudent(account.id, Date.now(), Boolean(current));
});

console.log(`Uvoz uspešan: ${enrollments.length} upisa predmeta. Grupa: ${(current ? current.group_code : group) ?? "potrebna provera"}.`);
if (activation) console.log(`Jednokratni aktivacioni kod: ${activation.code}`);
