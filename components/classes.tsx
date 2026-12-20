"use client";

import { CalendarOff, ChevronLeft, ChevronRight, Clock3, MapPin, Notebook, Projector, Users } from "lucide-react";
import { dates, localDate, localTime } from "../lib/dates";
import type { ClassRow } from "../lib/schedule";
import { Button, Field, Status } from "./shared";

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

export function ClassList({ schedule, actions, daily = false }: {
  schedule: Schedule; actions?: (item: ClassRow) => React.ReactNode; daily?: boolean;
}) {
  const days = [...new Set(schedule.classes.map((item) => item.date))].sort();
  if (!days.length) return <div className="empty-state" role="status">
    <span className="icon-tile"><CalendarOff size={22} strokeWidth={1.5} /></span>
    <p>{daily ? "Nema časova za ovaj dan." : "Nema časova u izabranom periodu."}</p>
    {daily && schedule.holidays[0] && <small>{schedule.holidays[0].name}</small>}
  </div>;
  return <div className="schedule-list">{days.map((date) => <section className="schedule-day" key={date}>
    {!daily && <h2 className="schedule-date">{new Intl.DateTimeFormat("sr-Latn", {
      dateStyle: "full", timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`))}</h2>}
    <ul className="class-items">{schedule.classes.filter((item) => item.date === date).map((item) =>
      <li key={item.id} className="schedule-item">
        <div className="schedule-item-main">
          <div className="class-name">
            <span className={`class-dot ${item.kind === "P" ? "lecture" : "exercise"}`} />
            <h3>{item.subject}</h3>
          </div>
          <div className="class-meta">
            <span className="meta-chip"><Clock3 /><span>{localTime(new Date(item.start_at))}–{localTime(new Date(item.end_at))}</span></span>
            <span className="meta-chip"><MapPin /><span>{item.room}</span></span>
            {item.groups && <span className="meta-chip"><Users /><span>{item.groups}</span></span>}
            {!daily && <span className="meta-chip">{item.kind === "P" ? <Projector /> : <Notebook />}
              {item.kind === "P" ? "Predavanje" : "Vežbe"}</span>}
          </div>
        </div>
        <div className="row class-actions">
        {(item.status || item.cancelled) && <Status value={item.status ?? "cancelled"} />}
        {actions?.(item)}
        </div>
      </li>)}</ul>
  </section>)}</div>;
}

export function WeekFilters({ from, change }: { from: string; change: (date: string) => void }) {
  const shift = (days: number) => {
    const date = new Date(`${from}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    change(localDate(date));
  };
  return <div className="row week-controls">
    <button type="button" className="icon-button" aria-label="Prethodna nedelja" title="Prethodna nedelja" onClick={() => shift(-7)}>
      <ChevronLeft size={18} />
    </button>
    <Field label="Nedelja koja sadrži datum" type="date" value={from}
      onChange={(event) => { if (event.target.value) change(event.target.value); }} />
    <button type="button" className="icon-button" aria-label="Sledeća nedelja" title="Sledeća nedelja" onClick={() => shift(7)}>
      <ChevronRight size={18} />
    </button>
    <Button secondary onClick={() => change(localDate())}>Danas</Button>
  </div>;
}

export function DayStrip({ from, to, selected, available, select }: {
  from: string; to: string; selected: string; available: string[]; select: (date: string) => void;
}) {
  const weekdays = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
  return <div className="day-strip" aria-label="Dan nastave">
    {dates(from, to).map((day, index) => (index < 5 || available.includes(day)) &&
      <button type="button" key={day} className="day-button" aria-pressed={day === selected} onClick={() => select(day)}>
        {weekdays[index]}<small>{Number(day.slice(8))}.{Number(day.slice(5, 7))}.</small>
      </button>)}
  </div>;
}
