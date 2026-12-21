import { readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { parse } from "csv-parse/sync";
import { z } from "zod";

export const seedDataDirectory = () => process.env.SEED_DATA_DIR || "data";

export function readSeedCsv(
  name: string,
  required: string[],
  directory = seedDataDirectory(),
) {
  return parse(readFileSync(join(directory, name), "utf8"), {
    bom: true,
    skip_empty_lines: true,
    columns: (headers: string[]) => {
      const missing = required.filter((column) => !headers.includes(column));
      if (missing.length)
        throw new Error(`${name}: nedostaju kolone ${missing.join(", ")}.`);
      return headers;
    },
  }) as Record<string, string>[];
}

const teacher = z.object({
  id_nastavnika: z.string().trim().min(1).max(80),
  ime: z.string().trim().min(1),
  prezime: z.string().trim().min(1),
  sifra_katedre: z.string().trim(),
  email: z.union([z.email().max(150), z.literal("")]),
  zvanje: z.string().trim(),
});

export function readSeedTeachers(directory = seedDataDirectory()) {
  const rows = readSeedCsv(
    "nastavnici.csv",
    ["id_nastavnika", "ime", "prezime", "sifra_katedre", "email", "zvanje"],
    directory,
  ).map((row, index) => {
    const result = teacher.safeParse(row);
    if (!result.success)
      throw new Error(
        `nastavnici.csv, red ${index + 2}: neispravni podaci nastavnika.`,
      );
    return result.data;
  });
  const ids = new Set<string>();
  for (const row of rows) {
    const id = row.id_nastavnika.toLocaleLowerCase("en");
    if (ids.has(id))
      throw new Error(
        `nastavnici.csv: ponovljen ID nastavnika ${row.id_nastavnika}.`,
      );
    ids.add(id);
  }
  return rows;
}

export function suggestedTeachingRole(title: string) {
  return /profesor|docent/i.test(title)
    ? "profesor"
    : /asistent|saradnik/i.test(title)
      ? "asistent"
      : "";
}

export function readSeedAssignments(
  teachers: ReturnType<typeof readSeedTeachers>,
  directory = seedDataDirectory(),
) {
  const staff = new Map(
    teachers.map((teacher) => [teacher.id_nastavnika, teacher]),
  );
  const subjects = new Map(
    readSeedCsv(
      "predmeti.csv",
      ["sifra_predmeta", "naziv_u_rasporedu"],
      directory,
    ).map((subject) => [subject.sifra_predmeta, subject.naziv_u_rasporedu]),
  );
  const report = process.env.SEED_ASSIGNMENTS_REPORT;
  const required = ["id_nastavnika", "sifra_predmeta", "skolska_godina"];
  const rows = report
    ? readSeedCsv(
        basename(report),
        [...required, "predlog_ovlascenja"],
        dirname(report),
      )
    : readSeedCsv("moderatori.csv", required, directory);
  const assignments = new Map<
    string,
    {
      teacherId: string;
      subject: string;
      academicYear: string;
      profesor: boolean;
    }
  >();
  for (const [index, row] of rows.entries()) {
    const teacher = staff.get(row.id_nastavnika);
    const subject = subjects.get(row.sifra_predmeta);
    const year = row.skolska_godina;
    if (!teacher || !subject)
      throw new Error(
        `Dodele, red ${index + 2}: nepoznat nastavnik ili predmet.`,
      );
    if (
      !/^\d{4}\/\d{2}$/.test(year) ||
      String(Number(year.slice(0, 4)) + 1).slice(-2) !== year.slice(5)
    ) {
      throw new Error(`Dodele, red ${index + 2}: neispravna školska godina.`);
    }
    const role = report
      ? row.predlog_ovlascenja.trim().toLocaleLowerCase("sr")
      : suggestedTeachingRole(teacher.zvanje);
    if (!["", "profesor", "asistent"].includes(role))
      throw new Error(
        `Dodele, red ${index + 2}: nepoznato ovlašćenje ${role}.`,
      );
    const assignment = {
      teacherId: teacher.id_nastavnika,
      subject,
      academicYear: year,
      profesor: role === "profesor",
    };
    const key = JSON.stringify([assignment.teacherId, subject, year]);
    const previous = assignments.get(key);
    if (previous && previous.profesor !== assignment.profesor)
      throw new Error(
        `Dodele, red ${index + 2}: protivrečna ovlašćenja za isti predmet i godinu.`,
      );
    assignments.set(key, assignment);
  }
  return [...assignments.values()];
}

export function readSeedStudents(directory = seedDataDirectory()) {
  const studentSchema = z.object({
    broj_indeksa: z.string().trim().min(1).max(80),
    ime: z.string().trim().min(1),
    prezime: z.string().trim().min(1),
    smer: z.enum(["ISiT", "MiO", ""]),
    email: z
      .union([z.email().max(150), z.literal("")])
      .optional()
      .default(""),
  });
  const students = readSeedCsv(
    "studenti.csv",
    ["broj_indeksa", "ime", "prezime", "smer"],
    directory,
  ).map((row, index) => {
    const result = studentSchema.safeParse(row);
    if (!result.success)
      throw new Error(
        `studenti.csv, red ${index + 2}: neispravni podaci studenta.`,
      );
    // The export marks only ISiT students, so an empty program means MiO.
    return { ...result.data, smer: result.data.smer || ("MiO" as const) };
  });
  const ids = new Set(
    students.map((student) => student.broj_indeksa.toLowerCase()),
  );
  if (ids.size !== students.length)
    throw new Error("studenti.csv: ponovljen broj indeksa.");
  const names = new Map(
    readSeedCsv(
      "predmeti.csv",
      ["sifra_predmeta", "naziv_u_rasporedu"],
      directory,
    ).map((subject) => [subject.sifra_predmeta, subject.naziv_u_rasporedu]),
  );
  const enrollments = readSeedCsv(
    "upisani_predmeti.csv",
    ["broj_indeksa", "sifra_predmeta", "skolska_godina"],
    directory,
  ).map((row, index) => {
    const subject = names.get(row.sifra_predmeta);
    if (!ids.has(row.broj_indeksa.toLowerCase()) || !subject)
      throw new Error(
        `upisani_predmeti.csv, red ${index + 2}: nepoznat student ili predmet.`,
      );
    const year = row.skolska_godina;
    if (
      !/^\d{4}\/\d{2}$/.test(year) ||
      String(Number(year.slice(0, 4)) + 1).slice(-2) !== year.slice(5)
    ) {
      throw new Error(
        `upisani_predmeti.csv, red ${index + 2}: neispravna školska godina.`,
      );
    }
    return {
      username: row.broj_indeksa,
      subject,
      academicYear: year,
      source: row.izvor || "CSV upis",
    };
  });
  const plan = readSeedCsv(
    "nastavni_plan.csv",
    ["program", "godina_studija", "sifra_predmeta"],
    directory,
  )
    .filter((row) => names.has(row.sifra_predmeta))
    .map((row) => {
      const program = z.enum(["ISiT", "MiO"]).parse(row.program);
      const studyYear = z.coerce
        .number()
        .int()
        .min(1)
        .max(4)
        .parse(row.godina_studija);
      return { subject: names.get(row.sifra_predmeta)!, program, studyYear };
    });
  return { students, enrollments, plan };
}

export function seedCsv(headers: string[], rows: Record<string, unknown>[]) {
  const cell = (value: unknown) =>
    `"${String(value ?? "").replaceAll('"', '""')}"`;
  return (
    "\uFEFF" +
    [
      headers.map(cell).join(","),
      ...rows.map((row) => headers.map((name) => cell(row[name])).join(",")),
    ].join("\n") +
    "\n"
  );
}
