"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { localDate, weekFrom } from "../../lib/dates";
import type { ClassRow } from "../../lib/schedule";
import { ClassList, DateFilters } from "../../components/classes";
import type { Subject } from "../../components/staff";
import {
  Card,
  Feedback,
  Select,
  useData,
  useNow,
} from "../../components/shared";
import { primaryButton, secondaryButton } from "../../components/ui-styles";

type Overview = { active: ClassRow[]; classes: ClassRow[]; serverNow: number };

export default function Page() {
  const options = useData<{ subjects: Subject[] }>("/api/admin/options");
  const [subject, setSubject] = useState("");
  const [period, setPeriod] = useState(() => [...weekFrom(localDate())]);
  const [tab, setTab] = useState("future");
  const schedule = useData<Overview>(
    `/api/moderation?from=${period[0]}&to=${period[1]}&subject=${subject}`,
  );
  const now = useNow(schedule.data?.serverNow);
  useEffect(() => {
    const timer = setInterval(schedule.refresh, 10_000);
    return () => clearInterval(timer);
  }, [schedule.refresh]);
  const classes =
    schedule.data?.classes.filter((item) => {
      if (item.start_at <= now && now < item.end_at && !item.cancelled)
        return false;
      return tab === "past" ? item.end_at <= now : item.end_at > now;
    }) ?? [];
  const active =
    schedule.data?.active.filter((item) => now < item.end_at) ?? [];
  const open = (item: ClassRow) => (
    <Link className={secondaryButton} href={`/moderacija/${item.id}`}>
      Otvori čas
    </Link>
  );
  return (
    <div className="grid gap-6">
      <header>
        <h1>Moji časovi</h1>
        <p className="mt-2 text-muted">
          Evidencija prisustva za predmete koji su ti dodeljeni.
        </p>
      </header>
      <Feedback error={options.error || schedule.error} />
      <Card title="Časovi u toku">
        <p className="text-sm text-muted">
          Svi tvoji aktivni časovi, nezavisno od filtera ispod.
        </p>
        {!schedule.data && !schedule.error && (
          <p role="status">Učitavanje časova…</p>
        )}
        {schedule.data &&
          (active.length ? (
            <ClassList
              schedule={{ classes: active, holidays: [] }}
              actions={(item) => (
                <Link className={primaryButton} href={`/moderacija/${item.id}`}>
                  Vodi evidenciju
                </Link>
              )}
            />
          ) : (
            <p role="status">Trenutno nemaš časova u toku.</p>
          ))}
      </Card>
      <Card title="Pregled termina">
        <div className="my-3 flex flex-wrap items-end gap-3">
          <Select
            label="Predmet"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          >
            <option value="">Svi moji predmeti</option>
            {options.data?.subjects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
          <DateFilters
            from={period[0]}
            to={period[1]}
            change={(from, to) => setPeriod([from, to])}
          />
        </div>
        <div className="mb-3 flex gap-2" aria-label="Vrsta termina">
          {[
            ["future", "Predstojeći"],
            ["past", "Održani / prošli"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              className={tab === value ? primaryButton : secondaryButton}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {options.data?.subjects.length === 0 && (
          <p>Nemaš dodeljenih predmeta.</p>
        )}
        {schedule.data && (
          <ClassList schedule={{ classes, holidays: [] }} actions={open} />
        )}
      </Card>
    </div>
  );
}
