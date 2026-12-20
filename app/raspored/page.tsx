"use client";

import { useEffect, useState } from "react";
import { createCalendar, googleCalendar } from "../../lib/calendar";
import { localDate, weekFrom, winter } from "../../lib/dates";
import { ClassList, DateFilters, type Schedule, WeekFilters } from "../../components/classes";
import { Button, Card, Feedback, request, useData } from "../../components/shared";

export default function Page() {
  const [date, setDate] = useState(() => localDate());
  const [now, setNow] = useState(Date.now);
  const [exportPeriod, setExportPeriod] = useState([winter.from, winter.to]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(0);
  const [from, to] = weekFrom(date);
  const schedule = useData<Schedule>(`/api/schedule?from=${from}&to=${to}`);
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(tick);
  }, []);
  return <div className="stack">
    <h1>Moj raspored</h1>
    <WeekFilters from={date} change={setDate} />
    <Feedback error={error || schedule.error} />
    {schedule.data && <ClassList schedule={schedule.data} actions={(item) => <>
      {!item.cancelled && <a href={googleCalendar(item)} target="_blank" rel="noreferrer">Google kalendar</a>}
      {!item.cancelled && item.status !== "present" && item.start_at <= now && now < item.end_at &&
        <Button disabled={busy === item.id} onClick={async () => {
          setBusy(item.id); setError("");
          try { await request(`/api/classes/${item.id}/attendance`, "POST"); schedule.refresh(); }
          catch (err) { setError((err as Error).message); }
          finally { setBusy(0); }
        }}>Potvrdi prisustvo</Button>}
    </>} />}
    {schedule.data?.holidays.filter((day) => ![0, 6].includes(new Date(`${day.date}T00:00:00Z`).getUTCDay()))
      .map((day) => <small key={day.date}>{day.date} · {day.name}</small>)}
    <Card title="Izvoz rasporeda">
      <div className="row">
        <DateFilters from={exportPeriod[0]} to={exportPeriod[1]} change={(a, b) => setExportPeriod([a, b])} />
        <Button secondary disabled={busy === -1} onClick={async () => {
          setBusy(-1); setError("");
          try {
            const result = await request<Schedule>(`/api/schedule?from=${exportPeriod[0]}&to=${exportPeriod[1]}`);
            if (!result.classes.some((item) => !item.cancelled)) throw new Error("Period nema časove za izvoz.");
            const url = URL.createObjectURL(new Blob([createCalendar(result.classes)], { type: "text/calendar;charset=utf-8" }));
            const anchor = document.createElement("a");
            anchor.href = url; anchor.download = "fon-raspored.ics"; anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (err) { setError((err as Error).message); }
          finally { setBusy(0); }
        }}>Preuzmi .ics</Button>
      </div>
      <small>Za ceo period u Google Calendar-u koristi Podešavanja → Uvoz i izvoz. Izmene se ne sinhronizuju automatski.</small>
    </Card>
  </div>;
}
