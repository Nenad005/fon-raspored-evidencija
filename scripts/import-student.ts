import { get, run, transaction } from "../lib/db.ts";
import { winter } from "../lib/dates.ts";
import { newActivation } from "../lib/credentials.ts";
import { readSeedStudents } from "../lib/seed-data.ts";
import { seedStudents, writeStudentSeedReport } from "../lib/seed-students.ts";

const index = process.argv[2];
if (!index) throw new Error("Upotreba: npm run db:student -- BROJ_INDEKSA [--nova-aktivacija]");
const year = process.env.SEED_ACADEMIC_YEAR || winter.year;
const data = readSeedStudents();
if (!data.students.some((row) => row.broj_indeksa === index)) throw new Error("Student nije pronađen u lokalnim podacima.");
if (!get("SELECT id FROM classes LIMIT 1")) throw new Error("Prvo pokreni npm run db:seed.");

const current = get<{ id: number }>("SELECT id FROM users WHERE username = ? AND role = 'student'", index);
const activation = !current || process.argv.includes("--nova-aktivacija") ? newActivation() : undefined;
// Groups are split by surname across the whole year, so the cohort is imported too. Other new
// accounts get an unknown code and stay inactive until npm run db:reactivate.
const result = transaction(() => {
  const summary = seedStudents(data, newActivation().hash, year, false);
  const account = get<{ id: number; group_code: string | null }>(
    "SELECT id, group_code FROM users WHERE username = ? AND role = 'student'", index)!;
  if (activation) {
    run("UPDATE users SET credential = ?, activated = 0 WHERE id = ?", activation.hash, account.id);
    run("DELETE FROM auth_sessions WHERE user_id = ?", account.id);
  }
  const enrollments = get<{ n: number }>("SELECT count(*) AS n FROM enrollments WHERE student_id = ?", account.id)!.n;
  return { summary, account, enrollments };
});

console.log(`Uvoz uspešan: ${result.enrollments} upisa predmeta. Grupa: ${result.account.group_code ?? "potrebna provera"}.`);
console.log(`Studenti iz CSV-a: ${result.summary.total}; novokreirani (neaktivirani): ${result.summary.created}.`);
if (result.summary.unresolved.length) console.log(`Upisi bez grupe: ${result.summary.unresolved.length}. Izveštaj: ${writeStudentSeedReport(result.summary.unresolved)}`);
if (activation) console.log(`Jednokratni aktivacioni kod: ${activation.code}`);
