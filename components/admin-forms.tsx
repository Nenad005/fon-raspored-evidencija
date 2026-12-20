"use client";

import { useState } from "react";
import type { ClassRow } from "../lib/schedule";
import { localDate, localTime } from "../lib/dates";
import { Button, Card, Feedback, Field, Select, request } from "./shared";
import { fullName, type Options } from "./staff";

export function ClassForm({ item, options, finish }: {
  item: ClassRow | null; options: Options; finish: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <Card title={item ? "Izmeni čas" : "Zakaži novi čas"}>
    <form className="grid gap-4" onSubmit={async (event) => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true); setError("");
      try {
        await request(item ? `/api/classes/${item.id}` : "/api/classes", item ? "PATCH" : "POST", {
          ...form, subjectId: Number(form.subjectId),
          groups: String(form.groups).toUpperCase().split(",").map((value) => value.trim()).filter(Boolean),
        });
        finish();
      } catch (err) { setError((err as Error).message); }
      finally { setBusy(false); }
    }}>
      <div className="flex flex-wrap items-end gap-2">
        <Select label="Predmet" name="subjectId" defaultValue={item?.subject_id} required>
          {options.subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}</option>)}
        </Select>
        <Select label="Tip" name="kind" defaultValue={item?.kind}>
          <option value="P">Predavanje</option><option value="V">Vežbe</option>
        </Select>
        <Field label="Grupe (npr. C4, C5)" name="groups" defaultValue={item?.groups} required />
        <Field label="Sala" name="room" defaultValue={item?.room} required />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Datum" type="date" name="date" defaultValue={item?.date ?? localDate()} required />
        <Field label="Početak" type="time" name="start" defaultValue={item ? localTime(new Date(item.start_at)) : "10:00"} required />
        <Field label="Kraj" type="time" name="end" defaultValue={item ? localTime(new Date(item.end_at)) : "12:00"} required />
      </div>
      <Feedback error={error} />
      <div className="flex flex-wrap items-end gap-2"><Button disabled={busy}>Sačuvaj čas</Button>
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
