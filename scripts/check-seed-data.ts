import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { databasePath } from "../lib/database-path.ts";
import { matchingGroups } from "../lib/groups.ts";
import { readSnapshot } from "../lib/snapshot.ts";
import {
  readSeedCsv,
  readSeedTeachers,
  seedCsv,
  suggestedTeachingRole,
  teachersById,
} from "../lib/seed-data.ts";

const teachers = readSeedTeachers();
const staff = teachersById(teachers);
const students = readSeedCsv("studenti.csv", [
  "broj_indeksa",
  "ime",
  "prezime",
  "godina_studija",
  "smer",
  "modul",
]);
const assignments = readSeedCsv("moderatori.csv", [
  "id_nastavnika",
  "sifra_predmeta",
  "skolska_godina",
  "status",
]);
const subjects = new Map(
  readSeedCsv("predmeti.csv", ["sifra_predmeta", "naziv_u_rasporedu"]).map(
    (subject) => [subject.sifra_predmeta, subject.naziv_u_rasporedu],
  ),
);
const ranges = readSnapshot().groups;
const studentsForReview = students.map((student) => {
  const groups = matchingGroups(
    ranges,
    Number(student.godina_studija),
    student.smer,
    student.modul,
    student.prezime,
  );
  const problems = [];
  if (!student.godina_studija) problems.push("Nedostaje godina studija");
  if (!student.smer) problems.push("Nedostaje smer");
  if (Number(student.godina_studija) >= 3 && !student.modul)
    problems.push("Proveriti modul za višu godinu");
  if (!groups.length) problems.push("Nema odgovarajuće grupe u rasponima");
  if (groups.length > 1) problems.push("Više mogućih grupa");
  return {
    ...student,
    predlog_grupe: groups.length === 1 ? groups[0] : "",
    moguce_grupe: groups.join(", "),
    provera:
      groups.length === 1 ? "Jednoznačno poklapanje" : problems.join("; "),
  };
});
const assignmentsForReview = assignments.map((assignment) => {
  const teacher = staff.get(assignment.id_nastavnika);
  const subject = subjects.get(assignment.sifra_predmeta);
  const suggestion = teacher ? suggestedTeachingRole(teacher.zvanje) : "";
  return {
    ...assignment,
    id_nastavnika: teacher?.id_nastavnika ?? assignment.id_nastavnika,
    ime: teacher?.ime ?? "",
    prezime: teacher?.prezime ?? "",
    zvanje: teacher?.zvanje ?? "",
    naziv_predmeta: subject ?? "",
    predlog_ovlascenja: suggestion,
    potvrda: "",
    provera: !teacher
      ? "Nepoznat nastavnik"
      : !subject
        ? "Nepoznat predmet"
        : !suggestion
          ? "Nedostaje zvanje; potvrditi i vezu i ovlašćenje"
          : "Potvrditi vezu, godinu i ovlašćenje",
  };
});
const reportRoot =
  process.env.SEED_REPORT_DIR || join(dirname(databasePath), "seed-reports");
mkdirSync(reportRoot, { recursive: true, mode: 0o700 });
// Every run gets its own directory so previously reviewed/edited reports are never overwritten.
const directory = mkdtempSync(join(reportRoot, "provera-"));
writeFileSync(
  join(directory, "studenti-za-proveru.csv"),
  seedCsv(
    [
      ...Object.keys(students[0] ?? {}),
      "predlog_grupe",
      "moguce_grupe",
      "provera",
    ],
    studentsForReview,
  ),
  { mode: 0o600 },
);
writeFileSync(
  join(directory, "nastavnici-dodele-za-potvrdu.csv"),
  seedCsv(
    [
      ...Object.keys(assignments[0] ?? {}),
      "ime",
      "prezime",
      "zvanje",
      "naziv_predmeta",
      "predlog_ovlascenja",
      "potvrda",
      "provera",
    ],
    assignmentsForReview,
  ),
  { mode: 0o600 },
);
console.log(
  `Studenti: ${students.length}; jednoznačna grupa: ${studentsForReview.filter((student) => student.predlog_grupe).length}.`,
);
console.log(
  `Nastavnici: ${teachers.length}; dodele koje čekaju potvrdu: ${assignments.length}.`,
);
console.log(`Izveštaji: ${directory}`);
console.log(
  "Izvorni CSV fajlovi i baza nisu promenjeni. Izveštaji su za proveru, ne predstavljaju odobrene dodele.",
);
