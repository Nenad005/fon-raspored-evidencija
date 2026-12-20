import { all, get, run, transaction } from "../lib/db.ts";
import { dates, instant, winter } from "../lib/dates.ts";
import { newActivation } from "../lib/credentials.ts";
import { readSnapshot } from "../lib/snapshot.ts";
import { assignStudent } from "../lib/schedule.ts";

const snapshot = readSnapshot();
const days = ["nedelja", "ponedeljak", "utorak", "sreda", "četvrtak", "petak", "subota"];
const teachingDays = new Map(snapshot.calendar.filter(([, , teaching]) => teaching)
  .map(([date, , , replacement]) => [date, replacement || days[new Date(`${date}T00:00:00Z`).getUTCDay()]]));

transaction(() => {
  for (const [code, name] of snapshot.departments) {
    run("INSERT OR IGNORE INTO departments VALUES (?, ?)", code, name);
  }
  for (const [year, categories] of Object.entries(snapshot.groups)) {
    for (const [category, ranges] of Object.entries(categories)) {
      const program = ["ISiT", "MiO"].includes(category) ? category :
        ["Informacioni sistemi", "Informacione tehnologije", "Softversko inženjerstvo",
          "Tehnologije elektronskog poslovanja", "Poslovna analitika", "Informaciono inženjerstvo"].includes(category) ? "ISiT" : "MiO";
      for (const range of ranges) {
        run("INSERT OR IGNORE INTO groups VALUES (?, ?, ?, ?)", range.grupa,
          Number(year.slice(-1)), program, category === program ? null : category);
      }
    }
  }
  for (const [name, department, lectures, exercises, minLectures, minExercises] of snapshot.subjects) {
    run("INSERT OR IGNORE INTO subjects (name, department) VALUES (?, ?)", name, department);
    run(`INSERT OR IGNORE INTO subject_rules
      SELECT id, ?, ?, ?, ?, ? FROM subjects WHERE name = ?`,
    winter.year, lectures, exercises, minLectures, minExercises, name);
  }
  if (!get("SELECT 1 FROM seed_runs WHERE name = 'fon-calendar'")) {
    for (const [date, name, teaching] of snapshot.calendar) {
      if (!teaching) run("INSERT OR IGNORE INTO non_teaching_days VALUES (?, ?)", date, name || "Nenastavni dan");
    }
    run("INSERT INTO seed_runs VALUES ('fon-calendar')");
  }

  const groupCodes = new Set(all<{ code: string }>("SELECT code FROM groups").map(({ code }) => code));
  for (const subjects of Object.values(snapshot.timetable)) {
    for (const [name, types] of Object.entries(subjects)) {
      run("INSERT OR IGNORE INTO subjects (name) VALUES (?)", name);
      const subject = get<{ id: number }>("SELECT id FROM subjects WHERE name = ?", name)!;
      for (const kind of ["P", "V"] as const) {
        for (const slot of types[kind] ?? []) {
          for (const date of dates(winter.from, winter.to)) {
            if (teachingDays.get(date) !== slot.dan.toLocaleLowerCase("sr")) continue;
            const start = instant(date, slot.od), end = instant(date, slot.do);
            const key = JSON.stringify([name, kind, date, slot.od, slot.do, slot.sala]);
            const result = run(`INSERT OR IGNORE INTO classes
              (source_key, subject_id, academic_year, kind, date, start_at, end_at, room)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, key, subject.id, winter.year, kind, date, start, end, slot.sala);
            if (!result.changes) continue;
            for (const group of slot.grupe) {
              if (!groupCodes.has(group)) throw new Error(`Nepoznata FON grupa: ${group}`);
              run("INSERT INTO class_groups VALUES (?, ?)", Number(result.lastInsertRowid), group);
            }
          }
        }
      }
    }
  }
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
  const existing = get<{ id: number }>("SELECT id FROM users WHERE username = ?", username);
  if (existing && !process.argv.includes("--nova-aktivacija")) continue;
  const activation = newActivation();
  transaction(() => {
    if (existing) {
      run("UPDATE users SET credential = ?, activated = 0 WHERE id = ?", activation.hash, existing.id);
      run("DELETE FROM auth_sessions WHERE user_id = ?", existing.id);
      return;
    }
    const result = run(`INSERT INTO users (username, first_name, last_name, role, group_code, department, credential)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, username, first, last, role, group,
    role === "moderator" ? demoSubject.department : null, activation.hash);
    const id = Number(result.lastInsertRowid);
    if (role === "moderator") run("INSERT INTO moderators VALUES (?, ?)", id, demoSubject.id);
    if (role === "student") {
      run("INSERT INTO enrollments VALUES (?, ?, ?, 'Demo upis')", id, demoSubject.id, winter.year);
      assignStudent(id, Date.now());
    }
  });
  console.log(`${username}: ${activation.code}`);
}
console.log(`Časovi: ${get<{ count: number }>("SELECT count(*) AS count FROM classes")!.count}`);
