"use client";

import { CalendarDays } from "lucide-react";
import { activityLabels, type Activity, type ActivityDay } from "../lib/calendar-activities";
import { Button } from "./shared";

const weekdays = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
const fullDate = new Intl.DateTimeFormat("sr-Latn", { dateStyle: "full", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("sr-Latn", { month: "long", timeZone: "UTC" });

export function CalendarLegend() {
  return <ul className="calendar-legend" aria-label="Legenda kalendara">
    {(Object.keys(activityLabels) as Activity[]).map((activity) => <li key={activity}>
      <span className="calendar-swatch" data-activity={activity} />{activityLabels[activity]}
    </li>)}
  </ul>;
}

export function MiniCalendar({ year, month, activities, selected, select, remove, busy }: {
  year: number;
  month: number;
  activities: Map<string, ActivityDay>;
  selected: string;
  select: (date: string) => void;
  remove?: (date: string) => void;
  busy: boolean;
}) {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const prefix = first.toISOString().slice(0, 7);
  const monthSelection = selected.startsWith(`${prefix}-`) ? selected : "";
  const detail = activities.get(monthSelection);

  return <section className="card mini-calendar" aria-labelledby={`month-${prefix}`}>
    <h2 className="calendar-month-title" id={`month-${prefix}`}><CalendarDays size={17} />{monthName.format(first)}</h2>
    <div className="calendar-grid calendar-weekdays" aria-hidden="true">
      {weekdays.map((day) => <span key={day}>{day}</span>)}
    </div>
    <div className="calendar-grid">
      {Array.from({ length: 42 }, (_, index) => {
        const day = index - offset + 1;
        if (day < 1 || day > count) return <span key={index} aria-hidden="true" />;
        const date = `${prefix}-${String(day).padStart(2, "0")}`;
        const activity = activities.get(date);
        const name = activity?.name ?? activityLabels.unknown;
        const label = fullDate.format(new Date(`${date}T00:00:00Z`));
        return <div className="calendar-cell" key={index}>
          <button type="button" className="calendar-date" data-activity={activity?.activity ?? "unknown"}
            aria-label={`${label}: ${name}`} aria-pressed={date === monthSelection}
            onClick={() => select(date === monthSelection ? "" : date)}>{day}</button>
          <div className="calendar-tooltip" aria-hidden="true"><strong>{label}</strong><span>{name}</span></div>
        </div>;
      })}
    </div>
    {monthSelection && <div className="calendar-detail" aria-live="polite">
      <div>
        <strong>{fullDate.format(new Date(`${monthSelection}T00:00:00Z`))}</strong>
        <p>{detail?.name ?? activityLabels.unknown}</p>
      </div>
      {remove && detail?.editable && <Button secondary disabled={busy} onClick={() => remove(monthSelection)}>Ukloni oznaku</Button>}
    </div>}
  </section>;
}
