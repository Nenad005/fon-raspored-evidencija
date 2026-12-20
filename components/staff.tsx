"use client";

import { useState } from "react";
import type { ClassRow } from "../lib/schedule";
import { Button, Card, Feedback, Field, Select, Status, request, useData } from "./shared";

export type Subject = {
  id: number; name: string; department: string | null;
  min_lectures?: number | null; min_exercises?: number | null;
};
export type Person = { id: number; first_name: string; last_name: string };
export type Options = {
  subjects: Subject[];
  groups: { code: string }[];
  students: (Person & { username: string; group_code: string | null })[];
  moderators: (Person & { department: string | null })[];
  assignments: { user_id: number; subject_id: number; name: string; first_name: string; last_name: string }[];
};
type Entry = Person & { username: string; status: string; last_reason: string | null };

export function fullName(person: { first_name: string; last_name: string }) {
  return `${person.first_name} ${person.last_name}`;
}

export function Roster({ item, close, editable }: { item: ClassRow; close: () => void; editable?: boolean }) {
  const url = `/api/classes/${item.id}/attendance`;
  const roster = useData<Entry[]>(url);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  return <Card title={`Evidencija · ${item.subject} · ${item.date}`}>
    <Button secondary onClick={close}>Zatvori evidenciju</Button>
    <Feedback error={error || roster.error} />
    {roster.data?.length === 0 && <p>Nema dodeljenih studenata.</p>}
    {roster.data?.map((student) => <div className="grid gap-4 border-b border-border py-2.5 last:border-b-0" key={student.id}>
      <div className="flex flex-wrap items-center gap-2"><strong>{fullName(student)}</strong><small>{student.username}</small><Status value={student.status} /></div>
      {student.last_reason && <small>Poslednja ispravka: {student.last_reason}</small>}
      {editable && !item.cancelled && item.end_at <= Date.now() && <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault();
        const values = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(student.id); setError("");
        try { await request(url, "PATCH", { ...values, studentId: student.id }); roster.refresh(); }
        catch (err) { setError((err as Error).message); }
        finally { setBusy(null); }
      }}>
        <Select label="Novi status" name="status" defaultValue={student.status === "absent" ? "absent" : "present"}>
          <option value="present">Prisutan</option><option value="absent">Odsutan</option>
        </Select>
        <Field label="Razlog ispravke" name="reason" required maxLength={300} />
        <Button disabled={busy !== null}>Sačuvaj ispravku</Button>
      </form>}
    </div>)}
  </Card>;
}
