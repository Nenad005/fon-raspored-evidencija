"use client";

import { useState } from "react";
import type { ClassRow } from "../lib/schedule";
import { academicYear, localDate, localTime, validDate } from "../lib/dates";
import { Button, Card, Feedback, Field, Select, request, useData } from "./shared";
import { fullName, type Options } from "./staff";
import { GroupPicker, type SubjectGroup } from "./group-picker";

export function ClassForm({ item, options, finish }: {
  item: ClassRow | null; options: Options; finish: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [subjectId, setSubjectId] = useState(String(item?.subject_id ?? options.subjects[0]?.id ?? ""));
  const [kind, setKind] = useState<"P" | "V">(item?.kind ?? "P");
  const [date, setDate] = useState(item?.date ?? localDate());
  const [selectedGroups, setSelectedGroups] = useState(item?.groups.split(",").map((group) => group.trim()).filter(Boolean) ?? []);
  const groups = useData<{ groups: SubjectGroup[] }>(subjectId && validDate(date)
    ? `/api/classes/groups?subject=${subjectId}&academicYear=${encodeURIComponent(academicYear(date))}` : null);
  const availableGroups = groups.data?.groups.filter((group) => group.kinds.includes(kind)) ?? [];
  const selected = selectedGroups.filter((code) => availableGroups.some((group) => group.code === code));
  return <Card title={item ? "Izmeni čas" : "Zakaži novi čas"}>
    <form className="grid gap-4" onSubmit={async (event) => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.currentTarget));
      if (!selected.length) { setError("Izaberi bar jednu grupu za ovaj predmet i tip nastave."); return; }
      setBusy(true); setError("");
      try {
        await request(item ? `/api/classes/${item.id}` : "/api/classes", item ? "PATCH" : "POST", {
          ...form, subjectId: Number(form.subjectId),
          groups: selected,
        });
        finish();
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
    }}>
      <div className="flex flex-wrap items-end gap-2">
        <Select label="Predmet" name="subjectId" value={subjectId} required onChange={(event) => {
          setSubjectId(event.target.value); setSelectedGroups([]);
        }}>
          {options.subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}
        </Select>
        <Select label="Tip" name="kind" value={kind} onChange={(event) => {
          setKind(event.target.value as "P" | "V"); setSelectedGroups([]);
        }}>
          <option value="P">Predavanje</option><option value="V">Vežbe</option>
        </Select>
        <Field label="Sala" name="room" defaultValue={item?.room} required />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Datum" type="date" name="date" value={date} required onChange={(event) => {
          const next = event.target.value;
          if (!validDate(next) || !validDate(date) || academicYear(next) !== academicYear(date)) setSelectedGroups([]);
          setDate(next);
        }} />
        <Field label="Početak" type="time" name="start" defaultValue={item ? localTime(new Date(item.start_at)) : "10:00"} required />
        <Field label="Kraj" type="time" name="end" defaultValue={item ? localTime(new Date(item.end_at)) : "12:00"} required />
      </div>
      {!groups.data && !groups.error && <p role="status">Učitavanje grupa predmeta…</p>}
      <GroupPicker groups={availableGroups} selected={selected} onChange={setSelectedGroups} disabled={busy || !groups.data} />
      <Feedback error={error || groups.error} />
      <div className="flex flex-wrap items-end gap-2"><Button disabled={busy || !availableGroups.length}>Sačuvaj čas</Button>
        <Button type="button" secondary onClick={finish}>Zatvori</Button></div>
    </form>
  </Card>;
}

export function AdministrationForms({ options, refresh }: { options: Options; refresh: () => void }) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [moderator, setModerator] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const department = options.moderators.find((item) => item.id === Number(moderator))?.department;
  const subject = options.subjects.find((item) => item.id === Number(subjectId));

  async function save(url: string, method: string, data: unknown) {
    setBusy(true); setError(""); setMessage("");
    try { await request(url, method, data); setMessage("Promena je sačuvana."); refresh(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return <Card title="Studenti i moderatori">
    <details><summary>Promeni grupu studentu</summary>
      <form className="flex flex-wrap items-end gap-2 border-b border-border py-2.5 last:border-b-0" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void save(`/api/admin/students/${data.get("student")}/group`, "PATCH", { group: data.get("group") });
      }}>
        <Select label="Student" name="student" required>{options.students.map((student) =>
          <option key={student.id} value={student.id}>{fullName(student)} · {student.group_code ?? "bez grupe"}</option>)}</Select>
        <Select label="Nova grupa" name="group" required>{options.groups.map((group) =>
          <option key={group.code}>{group.code}</option>)}</Select>
        <Button disabled={busy || !options.students.length}>Premesti</Button>
      </form>
    </details>
    <details><summary>Dodeli predmet moderatoru</summary>
      <form className="flex flex-wrap items-end gap-2 border-b border-border py-2.5 last:border-b-0" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void save("/api/admin/moderators", "POST", { userId: Number(moderator), subjectId: Number(data.get("subject")) });
      }}>
        <Select label="Nastavnik" value={moderator} onChange={(event) => setModerator(event.target.value)} required>
          <option value="">Izaberi nastavnika</option>{options.moderators.map((person) =>
            <option key={person.id} value={person.id}>{fullName(person)}</option>)}</Select>
        <Select key={moderator} label="Predmet sa iste katedre" name="subject" required>
          <option value="">Izaberi predmet</option>{options.subjects.filter((item) => department && item.department === department)
            .map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>
        <Button disabled={busy}>Dodeli</Button>
      </form>
      {options.assignments.map((item) => <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2.5 last:border-b-0" key={`${item.user_id}-${item.subject_id}`}>
        <span>{fullName(item)} · {item.name}</span>
        <Button secondary disabled={busy} onClick={() => void save("/api/admin/moderators", "DELETE",
          { userId: item.user_id, subjectId: item.subject_id })}>Ukloni dodelu</Button>
      </div>)}
    </details>
    <details><summary>Minimum prisustva po predmetu</summary>
      <form className="flex flex-wrap items-end gap-2 border-b border-border py-2.5 last:border-b-0" onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const count = (name: string) => data.get(name) === "" ? null : Number(data.get(name));
        void save("/api/admin/rules", "PATCH", {
          subjectId: Number(subjectId), minLectures: count("lectures"), minExercises: count("exercises"),
        });
      }}>
        <Select label="Predmet" value={subjectId} onChange={(event) => setSubjectId(event.target.value)} required>
          <option value="">Izaberi predmet</option>{options.subjects.map((item) =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        {subject && <div className="flex flex-wrap items-end gap-2" key={subject.id}>
          <Field label="Minimum P" name="lectures" type="number" min={0} max={100} defaultValue={subject.min_lectures ?? ""} />
          <Field label="Minimum V" name="exercises" type="number" min={0} max={100} defaultValue={subject.min_exercises ?? ""} />
          <Button disabled={busy}>Sačuvaj</Button>
        </div>}
      </form>
    </details>
    <Feedback error={error} message={message} />
  </Card>;
}
