"use client";

import { useEffect, useState } from "react";
import { DateFilters } from "../../components/classes";
import { Modal } from "../../components/modal";
import { AttendanceHeatmap, HeatmapLegend } from "../../components/attendance-heatmap";
import type { HeatmapClass, HeatmapData } from "../../lib/attendance-heatmap";
import {
  Card,
  Button,
  Feedback,
  Field,
  Select,
  useData,
} from "../../components/shared";

type Entry = {
  subject_id: number;
  name: string;
  academic_year: string;
  kind: string;
  classes: number;
  present: number;
  absent: number;
  planned: number;
  minimum_percent: number | null;
  required: number;
  meeting_minimum: number;
  students: {
    id: number;
    username: string;
    first_name: string;
    last_name: string;
    planned: number;
    present: number;
    required: number;
    percentage: number | null;
    meetsMinimum: boolean | null;
  }[];
};

export function Statistics({ from, to }: { from: string; to: string }) {
  const options = useData<{
    subjects: { id: number; name: string }[];
    groups: { code: string }[];
  }>("/api/admin/options?filters");
  const [period, setPeriod] = useState([from, to]);
  const [group, setGroup] = useState("");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const stats = useData<Entry[]>(
    `/api/statistics?from=${period[0]}&to=${period[1]}&group=${group}&subject=${subject}&academicYear=${encodeURIComponent(year)}`,
  );
  const selectedEntry = stats.data?.find(
    (item) => `${item.name}-${item.academic_year}-${item.kind}` === expanded,
  );
  useEffect(() => {
    const refresh = () => stats.refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [stats.refresh]);
  return (
    <div className="grid gap-4">
      <h1>Statistika nastave</h1>
      <div className="flex flex-wrap items-end gap-2">
        <DateFilters
          from={period[0]}
          to={period[1]}
          change={(from, to) => setPeriod([from, to])}
        />
        <Field
          label="Školska godina (opciono)"
          value={year}
          placeholder="2026/27"
          onChange={(event) => setYear(event.target.value)}
        />
        <Select
          label="Grupa"
          value={group}
          onChange={(event) => setGroup(event.target.value)}
        >
          <option value="">Sve grupe</option>
          {options.data?.groups?.map((item) => (
            <option key={item.code}>{item.code}</option>
          ))}
        </Select>
        <Select
          label="Predmet"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        >
          <option value="">Svi predmeti</option>
          {options.data?.subjects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </div>
      <Feedback error={stats.error || options.error} />
      <small>
        Održano, prisustva i odsustva odnose se na izabrani period. Minimum i
        procenat planiranih računaju se za celu školsku godinu, po studentu i
        tipu nastave. Podaci se osvežavaju kada se vratiš na stranicu i kada se
        pravila promene u drugoj kartici.
      </small>
      {stats.data && (
        <Card>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Predmet / godina</th>
                  <th>Tip</th>
                  <th>Održano</th>
                  <th>Prisustva</th>
                  <th>Odsustva</th>
                  <th>% prisustva</th>
                  <th>Minimum</th>
                  <th>Ispunjava</th>
                </tr>
              </thead>
              <tbody>
                {stats.data.map((item) => {
                  const key = `${item.name}-${item.academic_year}-${item.kind}`;
                  const open = expanded === key;
                  return (
                      <tr key={key}>
                        <td>
                          {item.name}
                          <br />
                          <small>{item.academic_year}</small>
                        </td>
                        <td>{item.kind}</td>
                        <td>{item.classes}</td>
                        <td>{item.present}</td>
                        <td>{item.absent}</td>
                        <td>
                          {item.present + item.absent
                            ? `${Math.round((100 * item.present) / (item.present + item.absent))}%`
                            : "—"}
                        </td>
                        <td>
                          {item.minimum_percent
                            ? `${item.minimum_percent}% planiranih`
                            : "Nije obavezno"}
                        </td>
                        <td>
                          {item.meeting_minimum} / {item.students.length}
                          <button
                            type="button"
                            className="mt-2 block cursor-pointer text-sm font-semibold text-accent underline underline-offset-2"
                            aria-expanded={open}
                            aria-haspopup="dialog"
                            onClick={() => setExpanded(open ? null : key)}
                          >
                            Po studentu
                          </button>
                        </td>
                      </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {selectedEntry && (
        <Modal
          title={`${selectedEntry.name} · ${selectedEntry.academic_year} · Po studentu`}
          onClose={() => setExpanded(null)}
        >
          <StudentTable
            key={`${expanded}-${group}`}
            group={group}
            entries={stats.data!.filter(
              (entry) =>
                entry.subject_id === selectedEntry.subject_id &&
                entry.academic_year === selectedEntry.academic_year,
            )}
          />
        </Modal>
      )}
    </div>
  );
}

function StudentTable({ entries, group }: { entries: Entry[]; group: string }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const context = entries[0];
  const heatmaps = useData<HeatmapData>(
    `/api/statistics/student?subjectId=${context.subject_id}&academicYear=${encodeURIComponent(context.academic_year)}&group=${encodeURIComponent(group)}`,
  );
  const classes = new Map<number, HeatmapClass[]>();
  for (const item of heatmaps.data?.classes ?? []) {
    const items = classes.get(item.student_id) ?? [];
    items.push(item);
    classes.set(item.student_id, items);
  }
  type Student = Entry["students"][number];
  const students = new Map<
    number,
    { person: Student; P?: Student; V?: Student }
  >();
  for (const entry of entries) {
    if (entry.kind !== "P" && entry.kind !== "V") continue;
    for (const person of entry.students) {
      const row = students.get(person.id) ?? { person };
      row[entry.kind] = person;
      students.set(person.id, row);
    }
  }
  const people = [...students.values()].sort(
    (a, b) =>
      a.person.last_name.localeCompare(b.person.last_name, "sr") ||
      a.person.first_name.localeCompare(b.person.first_name, "sr") ||
      a.person.username.localeCompare(b.person.username),
  );
  const matching = people.filter(({ person }) =>
    `${person.first_name} ${person.last_name} ${person.username}`
      .toLocaleLowerCase("sr")
      .includes(search.trim().toLocaleLowerCase("sr")),
  );
  const pageSize = 50;
  const pages = Math.max(1, Math.ceil(matching.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <HeatmapLegend />
        <Field
          label="Pretraži studenta"
          placeholder="Ime, prezime ili indeks"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(0);
          }}
        />
      </div>
      <Feedback error={heatmaps.error} />
      {!heatmaps.data && !heatmaps.error && (
        <p className="text-sm text-muted" role="status">Učitavanje prisustva…</p>
      )}
      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="text-sm">
          <caption className="sr-only">
            Ispunjenost minimuma predavanja i vežbi po studentu
          </caption>
          <thead>
            <tr>
              <th scope="col">Student</th>
              <th scope="col">Indeks</th>
              <th scope="col">Prisustvo po nedeljama</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {matching.slice(currentPage * pageSize, (currentPage + 1) * pageSize).map(({ person, P, V }) => {
              const p = P?.meetsMinimum;
              const v = V?.meetsMinimum;
              const known = typeof p === "boolean" && typeof v === "boolean";
              const color = !known
                ? "bg-secondary text-muted"
                : p && v
                  ? "bg-success text-success-foreground"
                  : !p && !v
                    ? "bg-danger text-danger-foreground"
                    : "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100";
              return (
                  <tr key={person.id}>
                    <th scope="row" className="align-middle font-medium text-foreground">
                      {person.first_name} {person.last_name}
                    </th>
                    <td className="align-middle whitespace-nowrap">{person.username}</td>
                    <td className="align-middle">
                      {heatmaps.data ? (
                        <AttendanceHeatmap
                          weeks={heatmaps.data.weeks}
                          classes={classes.get(person.id) ?? []}
                          now={heatmaps.data.serverNow}
                        />
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="align-middle">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}
                        title={!known ? "Nedostaje plan za P ili V" : `Predavanja: ${p ? "ispunjeno" : "nije ispunjeno"}; vežbe: ${v ? "ispunjeno" : "nije ispunjeno"}`}
                      >
                        {!known
                          ? "Nema plana"
                          : p && v
                            ? "Ispunjeno"
                            : !p && !v
                              ? "Nije ispunjeno"
                              : "Delimično"}
                      </span>
                    </td>
                  </tr>
              );
            })}
            {!matching.length && (
              <tr>
                <td colSpan={4}>Nema studenata za izabrane filtere.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <Button secondary disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
            Prethodna
          </Button>
          <span className="text-muted">{currentPage + 1} / {pages} · {matching.length} studenata</span>
          <Button secondary disabled={currentPage === pages - 1} onClick={() => setPage(currentPage + 1)}>
            Sledeća
          </Button>
        </div>
      )}
    </div>
  );
}
