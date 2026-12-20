"use client";

import { localDate, localTime } from "../lib/dates";
import type { ClassRow } from "../lib/schedule";
import { Button, Card, Field, Status } from "./shared";

export type CalendarDay = { date: string; name: string };
export type Schedule = { classes: ClassRow[]; holidays: CalendarDay[] };

export function DateFilters({ from, to, change }: {
  from: string; to: string; change: (from: string, to: string) => void;
}) {
  return <div className="row">
    <Field label="Od datuma" type="date" value={from} onChange={(event) => change(event.target.value, to)} />
    <Field label="Do datuma" type="date" value={to} onChange={(event) => change(from, event.target.value)} />
  </div>;
}

export function ClassList({ schedule, actions }: { schedule: Schedule; actions?: (item: ClassRow) => React.ReactNode }) {
  const days = [...new Set(schedule.classes.map((item) => item.date))].sort();
  if (!days.length) return <Card>Nema časova u izabranom periodu.</Card>;
  return <div className="stack">{days.map((date) => <Card key={date} title={new Intl.DateTimeFormat("sr-Latn", {
    dateStyle: "full", timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`))}>
    {schedule.classes.filter((item) => item.date === date).map((item) => <div key={item.id} className="row split classline">
      <div><strong>{item.subject}</strong><br /><small>
        {localTime(new Date(item.start_at))}–{localTime(new Date(item.end_at))} · {item.room} · {item.kind === "P" ? "Predavanje" : "Vežbe"}
        {item.groups ? ` · ${item.groups}` : ""}
      </small></div>
      <div className="row">
        {(item.status || item.cancelled) && <Status value={item.status ?? "cancelled"} />}
        {actions?.(item)}
      </div>
    </div>)}
  </Card>)}</div>;
}

export function WeekFilters({ from, change }: { from: string; change: (date: string) => void }) {
  const shift = (days: number) => {
    const date = new Date(`${from}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    change(localDate(date));
  };
  return <div className="row">
    <Button secondary onClick={() => shift(-7)}>Prethodna</Button>
    <Field label="Nedelja koja sadrži datum" type="date" value={from}
      onChange={(event) => { if (event.target.value) change(event.target.value); }} />
    <Button secondary onClick={() => shift(7)}>Sledeća</Button>
    <Button secondary onClick={() => change(localDate())}>Danas</Button>
  </div>;
}
