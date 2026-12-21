"use client";

import { useState } from "react";
import {
  CalendarDays,
  CalendarPlus,
  Download,
  Notebook,
  Projector,
  Users,
} from "lucide-react";
import { createCalendar, googleCalendar } from "../../lib/calendar";
import {
  academicYear,
  periodForDate,
  weekFrom,
  type TeachingPeriod,
} from "../../lib/dates";
import {
  ClassList,
  DateFilters,
  DayStrip,
  type Schedule,
  WeekFilters,
} from "../../components/classes";
import {
  Button,
  Card,
  Feedback,
  request,
  useData,
} from "../../components/shared";
import type { User } from "../../lib/http";
import { iconButton } from "../../components/ui-styles";

export function StudentSchedule({
  today,
  periods,
}: {
  today: string;
  periods: TeachingPeriod[];
}) {
  const [date, setDate] = useState(today);
  const period = periodForDate(periods, date);
  const [exportPeriod, setExportPeriod] = useState(() =>
    period ? [period.date_from, period.date_to] : [...weekFrom(today)],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0);
  const [from, to] = weekFrom(date);
  const schedule = useData<Schedule>(`/api/schedule?from=${from}&to=${to}`);
  const profile = useData<User>("/api/me");
  const weekdays = schedule.data?.classes.map((item) => item.date) ?? [];
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const selected =
    (weekday === 0 || weekday === 6) && !weekdays.includes(date)
      ? (weekdays[0] ?? from)
      : date || from;
  const daily = schedule.data && {
    classes: schedule.data.classes.filter((item) => item.date === selected),
    holidays: schedule.data.holidays.filter((item) => item.date === selected),
  };
  return (
    <div className="mx-auto grid max-w-[590px] gap-5 pt-2 sm:pt-3">
      <div className="text-center">
        <h1 className="uppercase">Raspored nastave</h1>
        {period && period.date_from <= to && period.date_to >= from && (
          <p className="mt-2 mb-0 text-lg font-light text-muted">
            <strong className="font-bold tracking-wide text-accent uppercase">
              {period.semester}
            </strong>{" "}
            semestar {period.academic_year}
          </p>
        )}
      </div>
      {profile.data && (
        <div className="flex items-center justify-center gap-2 text-sm text-muted">
          <CalendarDays size={18} /> Moj raspored{" "}
          <span className="mx-1 h-px w-3 bg-border" /> <Users size={18} />
          {profile.data.groups
            ?.filter((group) => group.academic_year === academicYear(date))
            .map((group) => group.group_code)
            .join(", ") || "Grupa nije dodeljena"}
        </div>
      )}
      <div className="grid justify-items-center gap-4">
        <WeekFilters from={date} change={setDate} />
        <DayStrip
          from={from}
          to={to}
          selected={selected}
          available={weekdays}
          select={setDate}
        />
      </div>
      <div className="flex justify-center gap-2" aria-label="Legenda rasporeda">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-400 px-2 py-1 text-xs font-semibold text-green-950">
          <Projector size={15} /> Predavanje
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-400 px-2 py-1 text-xs font-semibold text-blue-950">
          <Notebook size={15} /> Vežbe
        </span>
      </div>
      <Feedback error={error || schedule.error} />
      {daily && (
        <ClassList
          schedule={daily}
          daily
          actions={(item) => (
            <>
              {!item.cancelled && (
                <a
                  className={`${iconButton} border border-border`}
                  href={googleCalendar(item)}
                  target="_blank"
                  rel="noreferrer"
                  title="Dodaj u Google kalendar"
                  aria-label={`Dodaj ${item.subject} u Google kalendar`}
                >
                  <CalendarPlus size={17} />
                </a>
              )}
            </>
          )}
        />
      )}
      <p className="text-center text-sm text-muted">
        Za prijavu prisustva skeniraj QR kod koji moderator prikaže tokom časa.
      </p>
      <Card title="Izvoz rasporeda">
        <div className="flex flex-wrap items-end gap-2">
          <DateFilters
            from={exportPeriod[0]}
            to={exportPeriod[1]}
            change={(a, b) => setExportPeriod([a, b])}
          />
          <Button
            secondary
            disabled={busy === -1}
            onClick={async () => {
              setBusy(-1);
              setError("");
              try {
                const result = await request<Schedule>(
                  `/api/schedule?from=${exportPeriod[0]}&to=${exportPeriod[1]}`,
                );
                if (!result.classes.some((item) => !item.cancelled))
                  throw new Error("Period nema časove za izvoz.");
                const url = URL.createObjectURL(
                  new Blob([createCalendar(result.classes)], {
                    type: "text/calendar;charset=utf-8",
                  }),
                );
                const anchor = document.createElement("a");
                anchor.href = url;
                anchor.download = "fon-raspored.ics";
                anchor.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(0);
              }
            }}
          >
            <Download size={15} /> Preuzmi .ics
          </Button>
        </div>
        <small className="mt-2 block">
          Za ceo period u Google Calendar-u koristi Podešavanja → Uvoz i izvoz.
          Izmene se ne sinhronizuju automatski.
        </small>
      </Card>
    </div>
  );
}
