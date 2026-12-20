"use client";

import { useState } from "react";
import { winter } from "../../lib/dates";
import type { ClassRow } from "../../lib/schedule";
import { ClassList, DateFilters, type Schedule } from "../../components/classes";
import { Roster, type Subject } from "../../components/staff";
import { Button, Feedback, Select, useData } from "../../components/shared";

export default function Page() {
  const options = useData<{ subjects: Subject[] }>("/api/admin/options");
  const [subject, setSubject] = useState("");
  const selected = subject || options.data?.subjects[0]?.id || "";
  const [period, setPeriod] = useState([winter.from, winter.to]);
  const [roster, setRoster] = useState<ClassRow | null>(null);
  const schedule = useData<Schedule>(selected ? `/api/schedule?subject=${selected}&from=${period[0]}&to=${period[1]}` : null);
  return <div className="grid gap-4">
    <h1>Moji predmeti</h1>
    <p className="text-muted">Izaberi održani čas za pregled i ispravku prisustva.</p>
    <Feedback error={options.error || schedule.error} />
    {options.data && (options.data.subjects.length ? <div className="flex flex-wrap items-end gap-2">
      <Select label="Predmet" value={selected} onChange={(event) => { setSubject(event.target.value); setRoster(null); }}>
        {options.data.subjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
      <DateFilters from={period[0]} to={period[1]} change={(from, to) => { setPeriod([from, to]); setRoster(null); }} />
    </div> : <p>Nemaš dodeljenih predmeta.</p>)}
    {roster && <Roster key={roster.id} item={roster} editable close={() => setRoster(null)} />}
    {schedule.data && <ClassList schedule={schedule.data} actions={(item) =>
      <Button secondary onClick={() => setRoster(item)}>Evidencija</Button>
    } />}
  </div>;
}
