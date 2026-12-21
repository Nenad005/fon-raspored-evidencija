"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import type { User } from "../../lib/http";
import type { ActivityDay } from "../../lib/calendar-activities";
import { CalendarLegend, MiniCalendar } from "../../components/mini-calendar";
import {
  Button,
  Card,
  Feedback,
  Field,
  Select,
  request,
  useData,
} from "../../components/shared";
import { iconTile } from "../../components/ui-styles";

const allMonths = Array.from({ length: 12 }, (_, index) => index + 1);
const monthName = new Intl.DateTimeFormat("sr-Latn", {
  month: "long",
  timeZone: "UTC",
});

export default function Page() {
  const [year, setYear] = useState("2026");
  const [month, setMonth] = useState("");
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = useData<User>("/api/me");
  const calendar = useData<ActivityDay[]>(`/api/calendar?year=${year}`);
  const activities = new Map(calendar.data?.map((day) => [day.date, day]));
  const months = month ? [Number(month)] : allMonths;
  const isAdmin = profile.data?.role === "admin";

  async function save(
    method: "POST" | "DELETE",
    fields: Record<string, FormDataEntryValue>,
  ) {
    setBusy(true);
    setError("");
    try {
      await request("/api/calendar", method, fields);
      const date = String(fields.date);
      if (date.slice(0, 4) !== year) setYear(date.slice(0, 4));
      if (month && Number(month) !== Number(date.slice(5, 7))) setMonth("");
      setSelected(date);
      calendar.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="text-center">
        <span className={iconTile}>
          <CalendarDays size={22} strokeWidth={1.6} />
        </span>
        <h1 className="mt-2.5">Akademski kalendar</h1>
        <p className="mt-2 mb-0 text-sm text-muted">
          Nastava, ispitni rokovi i nenastavni dani.
        </p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5 border-b border-border pb-3.5">
        <div className="flex flex-wrap items-end gap-2">
          <Select
            label="Godina"
            value={year}
            onChange={(event) => {
              setYear(event.target.value);
              setSelected("");
            }}
          >
            {[...new Set(["2026", "2027", year])].sort().map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
          <Select
            label="Mesec"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value);
              setSelected("");
            }}
          >
            <option value="">Svi meseci</option>
            {allMonths.map((item) => (
              <option key={item} value={item}>
                {monthName.format(Date.UTC(2026, item - 1, 1))}
              </option>
            ))}
          </Select>
        </div>
        <CalendarLegend />
      </div>
      <Feedback error={error || calendar.error} />
      {isAdmin && (
        <Card>
          <details>
            <summary>Dodaj ili izmeni nenastavni dan</summary>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void save(
                  "POST",
                  Object.fromEntries(new FormData(event.currentTarget)),
                );
              }}
            >
              <Field label="Datum" type="date" name="date" required />
              <Field label="Naziv" name="name" required maxLength={150} />
              <Button disabled={busy}>Sačuvaj</Button>
            </form>
          </details>
        </Card>
      )}
      {calendar.data ? (
        <div className="grid items-start gap-3.5 min-[561px]:grid-cols-2 min-[861px]:grid-cols-3">
          {months.map((item) => (
            <MiniCalendar
              key={`${year}-${item}`}
              year={Number(year)}
              month={item}
              activities={activities}
              selected={selected}
              select={setSelected}
              busy={busy}
              remove={
                isAdmin ? (date) => void save("DELETE", { date }) : undefined
              }
            />
          ))}
        </div>
      ) : (
        !calendar.error && (
          <p className="text-muted" role="status">
            Učitavanje kalendara…
          </p>
        )
      )}
      <small className="text-center">
        Pređi preko dana ili ga izaberi za detalje. Zvanični podaci su dostupni
        do kraja septembra 2027.
      </small>
    </div>
  );
}
