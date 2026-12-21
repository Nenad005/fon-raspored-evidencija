"use client";

import { useState } from "react";
import Link from "next/link";
import type { ClassRow } from "../../lib/schedule";
import { localDate, weekFrom } from "../../lib/dates";
import { AdministrationForms, ClassForm } from "../../components/admin-forms";
import {
  ClassList,
  type Schedule,
  WeekFilters,
} from "../../components/classes";
import { fullName, type Options } from "../../components/staff";
import {
  Button,
  Feedback,
  Select,
  request,
  useData,
} from "../../components/shared";
import { secondaryButton } from "../../components/ui-styles";

export default function Page() {
  const options = useData<Options>("/api/admin/options");
  const [date, setDate] = useState(() => localDate());
  const [group, setGroup] = useState("");
  const [student, setStudent] = useState("");
  const [editing, setEditing] = useState<ClassRow | null | undefined>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [from, to] = weekFrom(date);
  const schedule = useData<Schedule>(
    options.data?.groups
      ? `/api/schedule?from=${from}&to=${to}&group=${group}${student ? `&student=${student}` : ""}`
      : null,
  );
  const refresh = () => {
    options.refresh();
    schedule.refresh();
  };
  return (
    <div className="grid gap-4">
      <h1>Administracija rasporeda</h1>
      <Link href="/organizacija" className={`${secondaryButton} w-fit`}>
        Organizacija predmeta i nastavni timovi
      </Link>
      <Feedback
        error={
          error ||
          options.error ||
          schedule.error ||
          (options.data && !options.data.groups
            ? "Ova stranica je samo za administratora."
            : "")
        }
      />
      {options.data?.groups && (
        <>
          <AdministrationForms options={options.data} refresh={refresh} />
          <div className="flex flex-wrap items-end gap-2">
            <WeekFilters from={date} change={setDate} />
            <Select
              label="Grupa"
              value={group}
              onChange={(event) => {
                setGroup(event.target.value);
                setStudent("");
              }}
            >
              <option value="">Sve grupe</option>
              {options.data.groups.map((item) => (
                <option key={item.code}>{item.code}</option>
              ))}
            </Select>
            <Select
              label="Student"
              value={student}
              onChange={(event) => {
                setStudent(event.target.value);
                setGroup("");
              }}
            >
              <option value="">Svi studenti</option>
              {options.data.students.map((item) => (
                <option key={item.id} value={item.id}>
                  {fullName(item)}
                </option>
              ))}
            </Select>
            <Button onClick={() => setEditing(null)}>Novi čas</Button>
          </div>
          {editing !== undefined && (
            <ClassForm
              key={editing?.id ?? "new"}
              item={editing}
              options={options.data}
              finish={() => {
                setEditing(undefined);
                schedule.refresh();
              }}
            />
          )}
          {schedule.data && (
            <ClassList
              schedule={schedule.data}
              actions={(item) => (
                <>
                  <Link
                    className={secondaryButton}
                    href={`/moderacija/${item.id}`}
                  >
                    Vodi evidenciju
                  </Link>
                  {!item.cancelled && item.start_at > Date.now() && (
                    <>
                      <Button secondary onClick={() => setEditing(item)}>
                        Izmeni
                      </Button>
                      <Button
                        secondary
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm(`Otkazati čas: ${item.subject}?`))
                            return;
                          setBusy(true);
                          setError("");
                          try {
                            await request(`/api/classes/${item.id}`, "DELETE");
                            schedule.refresh();
                          } catch (err) {
                            setError((err as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Otkaži
                      </Button>
                    </>
                  )}
                </>
              )}
            />
          )}
        </>
      )}
    </div>
  );
}
