"use client";

import { useEffect, useState } from "react";
import { winter } from "../../lib/dates";
import { DateFilters } from "../../components/classes";
import type { Options } from "../../components/staff";
import { Card, Feedback, Field, Select, useData } from "../../components/shared";

type Entry = { name: string; academic_year: string; kind: string; classes: number; present: number; absent: number; unrecorded: number;
  planned: number; minimum_percent: number | null; required: number; meeting_minimum: number;
  students: { id: number; first_name: string; last_name: string; planned: number; present: number; required: number; percentage: number | null; meetsMinimum: boolean | null }[] };

export default function Page() {
  const options = useData<Options>("/api/admin/options");
  const [period, setPeriod] = useState([winter.from, winter.to]);
  const [group, setGroup] = useState("");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState("");
  const stats = useData<Entry[]>(`/api/statistics?from=${period[0]}&to=${period[1]}&group=${group}&subject=${subject}&academicYear=${encodeURIComponent(year)}`);
  useEffect(() => {
    const refresh = () => stats.refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    const timer = setInterval(refresh, 5_000);
    return () => { window.removeEventListener("focus", refresh); window.removeEventListener("storage", refresh); clearInterval(timer); };
  }, [stats.refresh]);
  return <div className="grid gap-4">
    <h1>Statistika nastave</h1>
    <div className="flex flex-wrap items-end gap-2">
      <DateFilters from={period[0]} to={period[1]} change={(from, to) => setPeriod([from, to])} />
      <Field label="Školska godina (opciono)" value={year} placeholder="2026/27" onChange={(event) => setYear(event.target.value)} />
      <Select label="Grupa" value={group} onChange={(event) => setGroup(event.target.value)}>
        <option value="">Sve grupe</option>{options.data?.groups?.map((item) => <option key={item.code}>{item.code}</option>)}
      </Select>
      <Select label="Predmet" value={subject} onChange={(event) => setSubject(event.target.value)}>
        <option value="">Svi predmeti</option>{options.data?.subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </div>
    <Feedback error={stats.error || options.error} />
    <small>Održano i evidentirani statusi odnose se na izabrani period. Minimum i procenat planiranih računaju se za celu školsku godinu, po studentu i tipu nastave. Pravila se osvežavaju svakih 5 sekundi.</small>
    {stats.data && <Card><div className="overflow-x-auto"><table>
      <thead><tr><th>Predmet / godina</th><th>Tip</th><th>Održano</th><th>Prisustva</th><th>Odsustva</th><th>Nije evidentirano</th><th>% evidentiranih</th><th>Minimum</th><th>Ispunjava</th></tr></thead>
      <tbody>{stats.data.map((item) => <tr key={`${item.name}-${item.academic_year}-${item.kind}`}>
        <td>{item.name}<br /><small>{item.academic_year}</small></td><td>{item.kind}</td><td>{item.classes}</td><td>{item.present}</td><td>{item.absent}</td>
        <td>{item.unrecorded}</td><td>{item.present + item.absent ? `${Math.round(100 * item.present / (item.present + item.absent))}%` : "—"}</td>
        <td>{item.minimum_percent ? `${item.minimum_percent}% planiranih` : "Nije obavezno"}</td>
        <td>{item.meeting_minimum} / {item.students.length}<details><summary>Po studentu</summary>
          {item.students.map((student) => <p key={student.id} className="text-sm">{student.first_name} {student.last_name}: {student.present}/{student.planned}
            {" "}({student.percentage ?? "—"}%) · potrebno {student.required} · {student.meetsMinimum === null ? "Nema plana" : student.meetsMinimum ? "Ispunjeno" : "Nije ispunjeno"}</p>)}
        </details></td>
      </tr>)}</tbody>
    </table></div></Card>}
  </div>;
}
