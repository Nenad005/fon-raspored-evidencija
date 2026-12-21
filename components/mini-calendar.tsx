"use client";

import { CalendarDays } from "lucide-react";
import {
  activityLabels,
  type Activity,
  type ActivityDay,
} from "../lib/calendar-activities";
import { Button } from "./shared";
import { panel } from "./ui-styles";

const weekdays = ["Pon", "Uto", "Sre", "Čet", "Pet", "Sub", "Ned"];
const fullDate = new Intl.DateTimeFormat("sr-Latn", {
  dateStyle: "full",
  timeZone: "UTC",
});
const monthName = new Intl.DateTimeFormat("sr-Latn", {
  month: "long",
  timeZone: "UTC",
});
const grid = "grid grid-cols-7 gap-1.5";
const activityColors: Record<Activity, string> = {
  teaching:
    "border-green-200 bg-green-100 text-green-900 dark:border-green-800 dark:bg-green-950 dark:text-green-200",
  exam: "border-blue-200 bg-blue-100 text-blue-900 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-200",
  midterm:
    "border-amber-200 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
  break:
    "border-purple-200 bg-purple-100 text-purple-900 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-200",
  quiet: "border-border bg-secondary text-foreground",
  unknown: "border-border bg-surface text-muted",
};

export function CalendarLegend() {
  return (
    <ul
      className="flex flex-wrap gap-x-3 gap-y-1.5"
      aria-label="Legenda kalendara"
    >
      {(Object.keys(activityLabels) as Activity[]).map((activity) => (
        <li
          className="flex items-center gap-1.5 text-xs text-muted"
          key={activity}
        >
          <span
            className={`size-3 rounded-sm border ${activityColors[activity]}`}
            aria-hidden="true"
          />
          {activityLabels[activity]}
        </li>
      ))}
    </ul>
  );
}

export function MiniCalendar({
  year,
  month,
  activities,
  selected,
  select,
  remove,
  busy,
}: {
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

  return (
    <section className={`${panel} p-3.5`} aria-labelledby={`month-${prefix}`}>
      <h2
        className="mb-3 flex items-center gap-2 capitalize"
        id={`month-${prefix}`}
      >
        <CalendarDays className="text-muted" size={17} />
        {monthName.format(first)}
      </h2>
      <div
        className={`${grid} mb-1.5 text-center text-[0.69rem] font-semibold text-muted`}
        aria-hidden="true"
      >
        {weekdays.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className={grid}>
        {Array.from({ length: 42 }, (_, index) => {
          const day = index - offset + 1;
          if (day < 1 || day > count)
            return <span key={index} aria-hidden="true" />;
          const date = `${prefix}-${String(day).padStart(2, "0")}`;
          const activity = activities.get(date);
          const name = activity?.name ?? activityLabels.unknown;
          const label = fullDate.format(new Date(`${date}T00:00:00Z`));
          const selectedDay = date === monthSelection;
          const category = activity?.activity ?? "unknown";
          const column = index % 7;
          const tooltipPosition =
            column < 2
              ? "left-0"
              : column > 4
                ? "right-0"
                : "left-1/2 -translate-x-1/2";
          return (
            <div className="relative min-w-0" key={index}>
              <button
                type="button"
                data-activity={category}
                className={`peer min-h-9 w-full cursor-pointer rounded-md border py-1 text-xs font-semibold tabular-nums hover:border-current aria-pressed:outline-2 aria-pressed:outline-offset-1 aria-pressed:outline-focus min-[561px]:min-h-[30px] ${activityColors[category]}`}
                aria-label={`${label}: ${name}`}
                aria-pressed={selectedDay}
                onClick={() => select(selectedDay ? "" : date)}
              >
                {day}
              </button>
              {!selectedDay && (
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-full z-10 mt-1.5 hidden w-max max-w-44 gap-0.5 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs shadow-lg peer-hover:grid peer-focus-visible:grid ${tooltipPosition}`}
                >
                  <strong className="text-[0.7rem]">{label}</strong>
                  <span className="text-muted">{name}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {monthSelection && (
        <div
          className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border pt-2 text-sm"
          aria-live="polite"
        >
          <div>
            <strong>
              {fullDate.format(new Date(`${monthSelection}T00:00:00Z`))}
            </strong>
            <p className="mt-1 mb-0 text-muted">
              {detail?.name ?? activityLabels.unknown}
            </p>
          </div>
          {remove && detail?.editable && (
            <Button
              secondary
              disabled={busy}
              onClick={() => remove(monthSelection)}
            >
              Ukloni oznaku
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
