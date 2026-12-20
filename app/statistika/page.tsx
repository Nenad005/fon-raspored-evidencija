"use client";

import { useState } from "react";
import { winter } from "../../lib/dates";
import { DateFilters } from "../../components/classes";
import type { Options } from "../../components/staff";
import { Card, Feedback, Select, useData } from "../../components/shared";

type Entry = { name: string; kind: string; classes: number; present: number; absent: number; unrecorded: number };

export default function Page() {
  const options = useData<Options>("/api/admin/options");
  const [period, setPeriod] = useState([winter.from, winter.to]);
  const [group, setGroup] = useState("");
  const [subject, setSubject] = useState("");
  const stats = useData<Entry[]>(`/api/statistics?from=${period[0]}&to=${period[1]}&group=${group}&subject=${subject}`);
  return <div className="grid gap-4">
    <h1>Statistika nastave</h1>
    <div className="flex flex-wrap items-end gap-2">
      <DateFilters from={period[0]} to={period[1]} change={(from, to) => setPeriod([from, to])} />
      <Select label="Grupa" value={group} onChange={(event) => setGroup(event.target.value)}>
        <option value="">Sve grupe</option>{options.data?.groups?.map((item) => <option key={item.code}>{item.code}</option>)}
      </Select>
      <Select label="Predmet" value={subject} onChange={(event) => setSubject(event.target.value)}>
        <option value="">Svi predmeti</option>{options.data?.subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </div>
    <Feedback error={stats.error || options.error} />
    <small>Procenat se računa samo iz evidentiranih prisustava i odsustava na završenim časovima.</small>
    {stats.data && <Card><div className="overflow-x-auto"><table>
      <thead><tr><th>Predmet</th><th>Tip</th><th>Održano</th><th>Prisustva</th><th>Odsustva</th><th>Nije evidentirano</th><th>% prisustva</th></tr></thead>
      <tbody>{stats.data.map((item) => <tr key={`${item.name}-${item.kind}`}>
        <td>{item.name}</td><td>{item.kind}</td><td>{item.classes}</td><td>{item.present}</td><td>{item.absent}</td>
        <td>{item.unrecorded}</td><td>{item.present + item.absent ? `${Math.round(100 * item.present / (item.present + item.absent))}%` : "—"}</td>
      </tr>)}</tbody>
    </table></div></Card>}
  </div>;
}
