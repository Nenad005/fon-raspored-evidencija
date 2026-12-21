// Run from this repository. This exports only public academic data, no accounts or memberships.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "csv-parse/sync";

const origin = process.argv[2] ?? "../fon-raspored/src/data";
const json = (name: string) =>
  JSON.parse(readFileSync(join(origin, name), "utf8"));
const csv = (name: string) =>
  parse(readFileSync(`data/${name}`, "utf8"), {
    bom: true,
    columns: true,
    skip_empty_lines: true,
  }) as Record<string, string>[];
const calendar = [
  ...new Map(csv("kalendar.csv").map((row) => [row.datum, row])).values(),
];

const snapshot = {
  timetable: json("termini.json"),
  groups: json("raspored_grupa.json"),
  departments: csv("katedre.csv").map((row) => [row.sifra_katedre, row.naziv]),
  subjects: csv("predmeti.csv").map((row) => [
    row.naziv_u_rasporedu,
    row.sifra_katedre,
    row.fond_varira === "da" || !row.fond_P ? null : Number(row.fond_P),
    row.fond_varira === "da" || !row.fond_V ? null : Number(row.fond_V),
    row.min_prisustava_P ? Number(row.min_prisustava_P) : null,
    row.min_prisustava_V ? Number(row.min_prisustava_V) : null,
  ]),
  calendar: calendar.map((row) => [
    row.datum,
    row.naziv,
    row.nastava === "da",
    row.nadoknada_po_danu,
    row.kategorija,
  ]),
};

mkdirSync("fixtures", { recursive: true });
writeFileSync("fixtures/fon.json", JSON.stringify(snapshot) + "\n");
