"use client";

import type { ClassRow } from "../lib/schedule";
import { Button, Card, Feedback, Status, useData } from "./shared";

export type Subject = {
  id: number; name: string; department: string | null;
  min_lectures?: number | null; min_exercises?: number | null;
};
export type Person = { id: number; first_name: string; last_name: string };
export type Options = {
  subjects: Subject[];
  groups: { code: string; year: number; program: string; module: string | null }[];
  students: (Person & { username: string; group_code: string | null; program?: string | null;
    year_groups?: { academic_year: string; study_year: number; group_code: string }[] })[];
  moderators: (Person & { department: string | null })[];
  assignments: { user_id: number; subject_id: number; name: string; first_name: string; last_name: string }[];
};
type Entry = Person & { username: string; status: string; last_reason: string | null };

export function fullName(person: { first_name: string; last_name: string }) {
  return `${person.first_name} ${person.last_name}`;
}

export function Roster({ item, close }: { item: ClassRow; close: () => void }) {
  const url = `/api/classes/${item.id}/attendance`;
  const roster = useData<Entry[]>(url);
  return <Card title={`Evidencija · ${item.subject} · ${item.date}`}>
    <Button secondary onClick={close}>Zatvori evidenciju</Button>
    <Feedback error={roster.error} />
    {roster.data?.length === 0 && <p>Nema dodeljenih studenata.</p>}
    {roster.data?.map((student) => <div className="grid gap-4 border-b border-border py-2.5 last:border-b-0" key={student.id}>
      <div className="flex flex-wrap items-center gap-2"><strong>{fullName(student)}</strong><small>{student.username}</small><Status value={student.status} /></div>
      {student.last_reason && <small>Poslednja ispravka: {student.last_reason}</small>}
    </div>)}
  </Card>;
}
