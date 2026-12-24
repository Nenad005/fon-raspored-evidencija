import { all, assignStudent, get, run, transaction } from "../lib/db.ts";
import { dates, instant } from "../lib/dates.ts";
import { newActivation } from "../lib/credentials.ts";
import { readSnapshot } from "../lib/snapshot.ts";
import { readFileSync } from "node:fs";
import { db } from "../lib/db.ts";
import { summerSubjects } from "../lib/subject-catalog.ts";
import { hashSync } from "bcryptjs";
import {
  readSeedAssignments,
  readSeedStudents,
  readSeedTeachers,
} from "../lib/seed-data.ts";
import { seedStudents, writeStudentSeedReport } from "../lib/seed-students.ts";
import {
  qualityMinimum,
  qualitySubject,
  seedAttendance,
} from "../lib/seed-attendance.ts";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--test-passwords")) {
  throw new Error(
    "Dozvoljeno: npm run db:classes ili npm run db:seed. Za aktivaciju jednog naloga: npm run db:reactivate -- KORISNICKO_IME",
  );
}
const testMode = args.includes("--test-passwords");
// Validate private input before inserting anything.
const teachers = readSeedTeachers();
const assignments = readSeedAssignments(teachers);
const studentData = testMode ? readSeedStudents() : null;
const winter = get<{
  year: string;
  from: string;
  to: string;
}>(`SELECT academic_year AS year, date_from AS "from", date_to AS "to"
  FROM teaching_periods WHERE academic_year = '2026/27' AND semester = 'zimski'`);
if (!winter)
  throw new Error("Nedostaje nastavni period za uvezeni zimski raspored.");
const groupYear = process.env.SEED_ACADEMIC_YEAR || winter.year;
if (
  !/^\d{4}\/\d{2}$/.test(groupYear) ||
  String(Number(groupYear.slice(0, 4)) + 1).slice(-2) !== groupYear.slice(5)
) {
  throw new Error("SEED_ACADEMIC_YEAR mora biti školska godina, npr. 2026/27.");
}
const staffPasswords = {
  admin: hashSync("admin", 12),
  moderator: hashSync("moderator", 12),
};
const testPasswords = testMode
  ? {
      ...staffPasswords,
      student: hashSync("student", 12),
    }
  : null;
if (testMode)
  console.warn(
    "UPOZORENJE: demo režim postavlja zajedničke lozinke svim nalozima i odjavljuje sve sesije. Ne koristiti na javnom serveru.",
  );

const snapshot = readSnapshot();
const days = [
  "nedelja",
  "ponedeljak",
  "utorak",
  "sreda",
  "četvrtak",
  "petak",
  "subota",
];
const teachingDays = new Map(
  snapshot.calendar
    .filter(([, , teaching]) => teaching)
    .map(([date, , , replacement]) => [
      date,
      replacement || days[new Date(`${date}T00:00:00Z`).getUTCDay()],
    ]),
);

transaction(() => {
  for (const [code, name] of snapshot.departments) {
    run("INSERT OR IGNORE INTO departments VALUES (?, ?)", code, name);
  }
  for (const [year, categories] of Object.entries(snapshot.groups)) {
    for (const [category, ranges] of Object.entries(categories)) {
      const program = ["ISiT", "MiO"].includes(category)
        ? category
        : [
              "Informacioni sistemi",
              "Informacione tehnologije",
              "Softversko inženjerstvo",
              "Tehnologije elektronskog poslovanja",
              "Poslovna analitika",
              "Informaciono inženjerstvo",
            ].includes(category)
          ? "ISiT"
          : "MiO";
      for (const range of ranges) {
        run(
          "INSERT OR IGNORE INTO groups VALUES (?, ?, ?, ?)",
          range.grupa,
          Number(year.slice(-1)),
          program,
          category === program ? null : category,
        );
      }
    }
  }
  for (const [name, department] of snapshot.subjects) {
    run(
      "INSERT OR IGNORE INTO subjects (name, department, semester) VALUES (?, ?, ?)",
      name,
      department,
      summerSubjects.includes(name) ? "letnji" : "zimski",
    );
  }
  if (!get("SELECT 1 FROM seed_runs WHERE name = 'fon-calendar'")) {
    for (const [date, name, teaching] of snapshot.calendar) {
      if (!teaching)
        run(
          "INSERT OR IGNORE INTO non_teaching_days VALUES (?, ?)",
          date,
          name || "Nenastavni dan",
        );
    }
    run("INSERT INTO seed_runs VALUES ('fon-calendar')");
  }

  const groupCodes = new Set(
    all<{ code: string }>("SELECT code FROM groups").map(({ code }) => code),
  );
  for (const subjects of Object.values(snapshot.timetable)) {
    for (const [name, types] of Object.entries(subjects)) {
      run("INSERT OR IGNORE INTO subjects (name) VALUES (?)", name);
      const subject = get<{ id: number }>(
        "SELECT id FROM subjects WHERE name = ?",
        name,
      )!;
      if (
        get(
          "SELECT 1 FROM weekly_slots WHERE subject_id = ? AND academic_year = ? LIMIT 1",
          subject.id,
          winter.year,
        )
      )
        continue;
      for (const kind of ["P", "V"] as const) {
        for (const slot of types[kind] ?? []) {
          if (
            name === "Teorija sistema" &&
            kind === "V" &&
            instant("2026-01-01", slot.do) - instant("2026-01-01", slot.od) ===
              45 * 60_000
          )
            continue;
          for (const date of dates(winter.from, winter.to)) {
            if (teachingDays.get(date) !== slot.dan.toLocaleLowerCase("sr"))
              continue;
            const start = instant(date, slot.od),
              end = instant(date, slot.do);
            const key = JSON.stringify([
              name,
              kind,
              date,
              slot.od,
              slot.do,
              slot.sala,
            ]);
            const result = run(
              `INSERT OR IGNORE INTO classes
              (source_key, subject_id, academic_year, kind, date, start_at, end_at, room)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
              key,
              subject.id,
              winter.year,
              kind,
              date,
              start,
              end,
              slot.sala,
            );
            if (!result.changes) continue;
            for (const group of slot.grupe) {
              if (!groupCodes.has(group))
                throw new Error(`Nepoznata FON grupa: ${group}`);
              run(
                "INSERT INTO class_groups VALUES (?, ?)",
                Number(result.lastInsertRowid),
                group,
              );
            }
          }
        }
      }
    }
  }
  db.exec(readFileSync("db/008-import-weekly-slots.sql", "utf8"));
});

const demoAccounts = [
  ["admin", "Studentska", "služba", "admin", null],
  ["moderator", "Demo", "Asistent", "moderator", null],
  ["student", "Demo", "Student", "student", "C4"],
] as const;

const demoSubject = get<{ id: number; department: string }>(
  "SELECT id, department FROM subjects WHERE name = 'Projektovanje softvera'",
)!;
for (const [username, first, last, role, group] of demoAccounts) {
  const existing = get<{ id: number }>(
    "SELECT id FROM users WHERE username = ?",
    username,
  );
  if (existing) continue;
  const password =
    role === "student" ? testPasswords?.student : staffPasswords[role];
  const activation = password ? null : newActivation();
  transaction(() => {
    const result = run(
      `INSERT INTO users (username, first_name, last_name, role, department, credential, activated)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      username,
      first,
      last,
      role,
      role === "moderator" ? demoSubject.department : null,
      password ?? activation!.hash,
      Number(Boolean(password)),
    );
    const id = Number(result.lastInsertRowid);
    if (role === "moderator")
      run(
        "INSERT INTO moderators VALUES (?, ?, ?, 0)",
        id,
        demoSubject.id,
        winter.year,
      );
    if (role === "student") {
      run(
        "INSERT INTO enrollments VALUES (?, ?, ?, 'Demo upis')",
        id,
        demoSubject.id,
        winter.year,
      );
      for (const kind of ["P", "V"])
        run(
          "INSERT INTO enrollment_groups VALUES (?, ?, ?, ?, ?)",
          id,
          demoSubject.id,
          winter.year,
          kind,
          group,
        );
      assignStudent(id);
    }
  });
  if (activation) console.log(`${username}: ${activation.code}`);
}
{
  const added = transaction(() => {
    const departments = new Set(
      all<{ code: string }>("SELECT code FROM departments").map(
        (item) => item.code,
      ),
    );
    let count = 0;
    for (const teacher of teachers) {
      if (teacher.sifra_katedre && !departments.has(teacher.sifra_katedre)) {
        throw new Error(
          `Nastavnik ${teacher.id_nastavnika}: nepoznata katedra ${teacher.sifra_katedre}.`,
        );
      }
      // Rename in place: teaching assignments, QR codes and edits reference users.id.
      const matches = all<{
        id: number;
        username: string;
        role: string;
        first_name: string;
        last_name: string;
      }>(
        `SELECT id, username, role, first_name, last_name FROM users
         WHERE username IN (?, ?)`,
        teacher.id_nastavnika,
        teacher.prethodni_id || null,
      );
      const user = matches[0];
      if (matches.length > 1)
        throw new Error(
          `Postoje i stari i novi nalog za ${teacher.id_nastavnika}. Proveri pre uvoza.`,
        );
      if (user) {
        if (
          user.role !== "moderator" ||
          user.username.toLowerCase() === "moderator" ||
          user.first_name !== teacher.ime ||
          user.last_name !== teacher.prezime
        )
          throw new Error(
            `ID ${teacher.id_nastavnika} ili prethodni ID već pripada drugom nalogu.`,
          );
        if (user.username !== teacher.id_nastavnika)
          run(
            "UPDATE users SET username = ? WHERE id = ?",
            teacher.id_nastavnika,
            user.id,
          );
        continue;
      }
      run(
        `INSERT INTO users (username, first_name, last_name, email, role, department, credential, activated)
        VALUES (?, ?, ?, ?, 'moderator', ?, ?, 1)`,
        teacher.id_nastavnika,
        teacher.ime,
        teacher.prezime,
        teacher.email,
        teacher.sifra_katedre || null,
        staffPasswords.moderator,
      );
      count += 1;
    }
    for (const assignment of assignments) {
      const subject = get<{ id: number }>(
        "SELECT id FROM subjects WHERE name = ?",
        assignment.subject,
      );
      const teacher = get<{ id: number }>(
        "SELECT id FROM users WHERE username = ? AND role = 'moderator'",
        assignment.teacherId,
      );
      if (!subject || !teacher)
        throw new Error(
          `Dodela nije moguća: ${assignment.teacherId}, ${assignment.subject}.`,
        );
      run(
        `INSERT INTO moderators (user_id, subject_id, academic_year, profesor) VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, subject_id, academic_year) DO UPDATE SET profesor = excluded.profesor`,
        teacher.id,
        subject.id,
        assignment.academicYear,
        Number(assignment.profesor),
      );
    }
    if (testPasswords) {
      const studentSummary = seedStudents(
        studentData!,
        testPasswords.student,
        groupYear,
      );
      const attendance = seedAttendance(groupYear);
      for (const role of ["admin", "moderator", "student"] as const) {
        run(
          "UPDATE users SET credential = ?, activated = 1 WHERE role = ?",
          testPasswords[role],
          role,
        );
      }
      run("DELETE FROM auth_sessions");
      return { teachers: count, students: studentSummary, attendance };
    }
    return { teachers: count, students: null, attendance: null };
  });
  console.log(
    `Nastavnički nalozi iz CSV-a: ${teachers.length}; novokreirani: ${added.teachers}. Prijava: imeprezime1, imeprezime2…`,
  );
  console.log(
    `Predmetne dodele: ${assignments.length}; profesorske: ${assignments.filter((row) => row.profesor).length}; asistentske: ${assignments.filter((row) => !row.profesor).length}.`,
  );
  console.log(
    "Prazan predlog znači asistent. Uvozne dodele su usklađene po predmetu i godini; ostale dodele nisu menjane.",
  );
  if (added.students && added.attendance) {
    console.log(
      `Studenti iz CSV-a: ${added.students.total}; novokreirani: ${added.students.created}; redovi upisa: ${added.students.enrollmentRows}.`,
    );
    console.log(
      `Grupe za ${groupYear}: ${added.students.groups} dodela po predmetu i tipu nastave, samo iz FON rasporeda.`,
    );
    console.log(
      `Upisi bez jednoznačne grupe: ${added.students.unresolved.length}. Izveštaj: ${writeStudentSeedReport(added.students.unresolved)}`,
    );
    console.log(
      `Nasumično prisustvo za održane časove: ${added.attendance.present} prisutnih, ${added.attendance.absent} odsutnih. ${qualitySubject}: minimum ${qualityMinimum}% za P i V.`,
    );
    console.log(
      "Test prijava: admin / admin; zaposleni / moderator; studenti / student. Svi nalozi su aktivirani.",
    );
  } else {
    console.log(
      "Novi nalozi: admin / admin; zaposleni / moderator. Postojeće lozinke i sesije nisu menjane. Studenti i simulacija: npm run db:seed.",
    );
  }
}
console.log(
  `Časovi: ${get<{ count: number }>("SELECT count(*) AS count FROM classes")!.count}`,
);
