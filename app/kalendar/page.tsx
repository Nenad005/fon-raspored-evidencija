"use client";

import { useState } from "react";
import type { User } from "../../lib/http";
import type { CalendarDay } from "../../components/classes";
import { Button, Card, Feedback, Field, Select, request, useData } from "../../components/shared";

export default function Page() {
  const [year, setYear] = useState("2026");
  const [month, setMonth] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profile = useData<User>("/api/me");
  const calendar = useData<CalendarDay[]>(`/api/calendar?year=${year}`);
  const shown = calendar.data?.filter((day) => !month || day.date.slice(5, 7) === month);
  return <div className="stack">
    <h1>Nenastavni dani</h1>
    <small>Zvanični podaci su dostupni do kraja septembra 2027.</small>
    <div className="row">
      <Select label="Godina" value={year} onChange={(event) => setYear(event.target.value)}>
        <option>2026</option><option>2027</option>
      </Select>
      <Select label="Mesec" value={month} onChange={(event) => setMonth(event.target.value)}>
        <option value="">Svi meseci</option>
        {Array.from({ length: 12 }, (_, index) => <option key={index} value={String(index + 1).padStart(2, "0")}>
          {new Intl.DateTimeFormat("sr-Latn", { month: "long", timeZone: "UTC" }).format(Date.UTC(2026, index, 1))}
        </option>)}
      </Select>
    </div>
    <Feedback error={error || calendar.error} />
    {profile.data?.role === "admin" && <Card title="Dodaj ili izmeni nenastavni dan">
      <form className="row" onSubmit={async (event) => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        setBusy(true); setError("");
        try { await request("/api/calendar", "POST", fields); setYear(String(fields.date).slice(0, 4)); setMonth(""); calendar.refresh(); }
        catch (err) { setError((err as Error).message); }
        finally { setBusy(false); }
      }}>
        <Field label="Datum" type="date" name="date" required />
        <Field label="Naziv" name="name" required maxLength={150} />
        <Button disabled={busy}>Sačuvaj</Button>
      </form>
    </Card>}
    <Card>{shown?.length ? shown.map((day) => <div className="row split classline" key={day.date}>
      <span>{day.date} · {day.name}</span>
      {profile.data?.role === "admin" && <Button secondary disabled={busy} onClick={async () => {
        setBusy(true); setError("");
        try { await request("/api/calendar", "DELETE", { date: day.date }); calendar.refresh(); }
        catch (err) { setError((err as Error).message); }
        finally { setBusy(false); }
      }}>Ukloni</Button>}
    </div>) : "Nema evidentiranih nenastavnih dana za ovaj period."}</Card>
  </div>;
}
