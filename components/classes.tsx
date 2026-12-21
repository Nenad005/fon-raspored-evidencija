"use client";

import {
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Notebook,
  Projector,
  Users,
} from "lucide-react";
import { dates, localDate, localTime } from "../lib/dates";
import type { ClassRow } from "../lib/schedule";
import { Button, Field, GuestBadge, Status } from "./shared";
import { iconButton, iconTile } from "./ui-styles";

const chip =
  "inline-flex max-w-full items-center gap-1.5 rounded-full bg-secondary px-2 py-1 text-xs wrap-anywhere [&>svg]:size-[13px] [&>svg]:shrink-0";

export type CalendarDay = { date: string; name: string };
export type Schedule = { classes: ClassRow[]; holidays: CalendarDay[] };

export function DateFilters({
  from,
  to,
  change,
}: {
  from: string;
  to: string;
  change: (from: string, to: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field
        label="Od datuma"
        type="date"
        value={from}
        onChange={(event) => change(event.target.value, to)}
      />
      <Field
        label="Do datuma"
        type="date"
        value={to}
        onChange={(event) => change(from, event.target.value)}
      />
    </div>
  );
}

export function ClassList({
  schedule,
  actions,
  daily = false,
}: {
  schedule: Schedule;
  actions?: (item: ClassRow) => React.ReactNode;
  daily?: boolean;
}) {
  const days = [...new Set(schedule.classes.map((item) => item.date))].sort();
  if (!days.length)
    return (
      <div
        className="grid place-items-center gap-1.5 px-2.5 py-5 text-center text-muted"
        role="status"
      >
        <span className={iconTile}>
          <CalendarOff size={22} strokeWidth={1.5} />
        </span>
        <p className="mt-1 mb-0">
          {daily
            ? "Nema časova za ovaj dan."
            : "Nema časova u izabranom periodu."}
        </p>
        {daily && schedule.holidays[0] && (
          <small>{schedule.holidays[0].name}</small>
        )}
      </div>
    );
  return (
    <div className="grid gap-4">
      {days.map((date) => (
        <section className="min-w-0" key={date}>
          {!daily && (
            <h2 className="mb-0 border-b border-border py-2 text-muted capitalize">
              {new Intl.DateTimeFormat("sr-Latn", {
                dateStyle: "full",
                timeZone: "UTC",
              }).format(new Date(`${date}T00:00:00Z`))}
            </h2>
          )}
          <ul>
            {schedule.classes
              .filter((item) => item.date === date)
              .map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border py-3 sm:py-4"
                >
                  <div className="min-w-0 flex-[1_1_300px]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`size-2.5 shrink-0 rounded-full ${item.kind === "P" ? "bg-green-400" : "bg-blue-400"}`}
                      />
                      <h3 className="text-base leading-tight font-medium">
                        {item.subject}
                      </h3>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <span className={chip}>
                        <Clock3 />
                        <span>
                          {localTime(new Date(item.start_at))}–
                          {localTime(new Date(item.end_at))}
                        </span>
                      </span>
                      <span className={chip}>
                        <MapPin />
                        <span>{item.room}</span>
                      </span>
                      {item.groups && (
                        <span className={chip}>
                          <Users />
                          <span>{item.groups}</span>
                        </span>
                      )}
                      {!daily && (
                        <span className={chip}>
                          {item.kind === "P" ? <Projector /> : <Notebook />}
                          {item.kind === "P" ? "Predavanje" : "Vežbe"}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                    {!!(item.status || item.cancelled) && (
                      <Status value={item.status ?? "cancelled"} />
                    )}
                    {item.guest && <GuestBadge />}
                    {actions?.(item)}
                  </div>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function WeekFilters({
  from,
  change,
}: {
  from: string;
  change: (date: string) => void;
}) {
  const shift = (days: number) => {
    const date = new Date(`${from}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    change(localDate(date));
  };
  return (
    <div className="flex flex-wrap items-end justify-center gap-2">
      <button
        type="button"
        className={`${iconButton} min-h-[38px] border border-border`}
        aria-label="Prethodna nedelja"
        title="Prethodna nedelja"
        onClick={() => shift(-7)}
      >
        <ChevronLeft size={18} />
      </button>
      <Field
        label="Nedelja koja sadrži datum"
        type="date"
        value={from}
        onChange={(event) => {
          if (event.target.value) change(event.target.value);
        }}
      />
      <button
        type="button"
        className={`${iconButton} min-h-[38px] border border-border`}
        aria-label="Sledeća nedelja"
        title="Sledeća nedelja"
        onClick={() => shift(7)}
      >
        <ChevronRight size={18} />
      </button>
      <Button secondary onClick={() => change(localDate())}>
        Danas
      </Button>
    </div>
  );
}

export function DayStrip({
  from,
  to,
  selected,
  available,
  select,
}: {
  from: string;
  to: string;
  selected: string;
  available: string[];
  select: (date: string) => void;
}) {
  const weekdays = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
  return (
    <div
      className="flex flex-wrap justify-center gap-1.5"
      aria-label="Dan nastave"
    >
      {dates(from, to).map(
        (day, index) =>
          (index < 5 || available.includes(day)) && (
            <button
              type="button"
              key={day}
              className="group grid min-w-[49px] cursor-pointer gap-0.5 rounded-lg border border-border p-1.5 text-center text-sm font-medium hover:bg-secondary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
              aria-pressed={day === selected}
              onClick={() => select(day)}
            >
              {weekdays[index]}
              <small className="text-[0.69rem] group-aria-pressed:text-inherit group-aria-pressed:opacity-75">
                {Number(day.slice(8))}.{Number(day.slice(5, 7))}.
              </small>
            </button>
          ),
      )}
    </div>
  );
}
