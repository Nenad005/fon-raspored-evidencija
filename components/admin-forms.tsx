"use client";

import { useState } from "react";
import type { ClassRow } from "../lib/schedule";
import { academicYear, localDate, localTime, validDate } from "../lib/dates";
import {
  Button,
  Card,
  Feedback,
  Field,
  Select,
  request,
  useData,
} from "./shared";
import { fullName, type Options } from "./staff";
import { GroupPicker, type SubjectGroup } from "./group-picker";

export function ClassForm({
  item,
  options,
  finish,
}: {
  item: ClassRow | null;
  options: Options;
  finish: () => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [subjectId, setSubjectId] = useState(
    String(item?.subject_id ?? options.subjects[0]?.id ?? ""),
  );
  const [kind, setKind] = useState<"P" | "V">(item?.kind ?? "P");
  const [date, setDate] = useState(item?.date ?? localDate());
  const [selectedGroups, setSelectedGroups] = useState(
    item?.groups
      .split(",")
      .map((group) => group.trim())
      .filter(Boolean) ?? [],
  );
  const groups = useData<{ groups: SubjectGroup[] }>(
    subjectId && validDate(date)
      ? `/api/classes/groups?subject=${subjectId}&academicYear=${encodeURIComponent(academicYear(date))}`
      : null,
  );
  const availableGroups =
    groups.data?.groups.filter((group) => group.kinds.includes(kind)) ?? [];
  const selected = selectedGroups.filter((code) =>
    availableGroups.some((group) => group.code === code),
  );
  return (
    <Card title={item ? "Izmeni čas" : "Zakaži novi čas"}>
      <form
        className="grid gap-4"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = Object.fromEntries(new FormData(event.currentTarget));
          if (!selected.length) {
            setError("Izaberi bar jednu grupu za ovaj predmet i tip nastave.");
            return;
          }
          setBusy(true);
          setError("");
          try {
            await request(
              item ? `/api/classes/${item.id}` : "/api/classes",
              item ? "PATCH" : "POST",
              {
                ...form,
                subjectId: Number(form.subjectId),
                groups: selected,
              },
            );
            finish();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <Select
            label="Predmet"
            name="subjectId"
            value={subjectId}
            required
            onChange={(event) => {
              setSubjectId(event.target.value);
              setSelectedGroups([]);
            }}
          >
            {options.subjects.map((subject) => (
              <option value={subject.id} key={subject.id}>
                {subject.name}
              </option>
            ))}
          </Select>
          <Select
            label="Tip"
            name="kind"
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as "P" | "V");
              setSelectedGroups([]);
            }}
          >
            <option value="P">Predavanje</option>
            <option value="V">Vežbe</option>
          </Select>
          <Field label="Sala" name="room" defaultValue={item?.room} required />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="Datum"
            type="date"
            name="date"
            value={date}
            required
            onChange={(event) => {
              const next = event.target.value;
              if (
                !validDate(next) ||
                !validDate(date) ||
                academicYear(next) !== academicYear(date)
              )
                setSelectedGroups([]);
              setDate(next);
            }}
          />
          <Field
            label="Početak"
            type="time"
            name="start"
            defaultValue={item ? localTime(new Date(item.start_at)) : "10:00"}
            required
          />
          <Field
            label="Kraj"
            type="time"
            name="end"
            defaultValue={item ? localTime(new Date(item.end_at)) : "12:00"}
            required
          />
        </div>
        {!groups.data && !groups.error && (
          <p role="status">Učitavanje grupa predmeta…</p>
        )}
        <GroupPicker
          groups={availableGroups}
          selected={selected}
          onChange={setSelectedGroups}
          disabled={busy || !groups.data}
        />
        <Feedback error={error || groups.error} />
        <div className="flex flex-wrap items-end gap-2">
          <Button disabled={busy || !availableGroups.length}>
            Sačuvaj čas
          </Button>
          <Button type="button" secondary onClick={finish}>
            Zatvori
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function AdministrationForms({
  options,
  refresh,
}: {
  options: Options;
  refresh: () => void;
}) {
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [studentId, setStudentId] = useState(
    String(options.students[0]?.id ?? ""),
  );
  const [year, setYear] = useState(academicYear(localDate()));
  const student = options.students.find(
    (item) => String(item.id) === studentId,
  );
  const studentGroups =
    student?.groups?.filter((group) => group.academic_year === year) ?? [];
  const availableGroups = options.groups.filter(
    (group) =>
      (!student?.program || group.program === student.program) &&
      !studentGroups.some((entry) => entry.group_code === group.code),
  );
  return (
    <Card title="Studenti">
      <details>
        <summary>Promeni grupu studentu</summary>
        <form
          className="flex flex-wrap items-end gap-2 py-2.5"
          onSubmit={async (event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            setBusy(true);
            setError("");
            setMessage("");
            try {
              await request(
                `/api/admin/students/${data.get("student")}/group`,
                "PATCH",
                { group: data.get("group"), academicYear: year },
              );
              refresh();
              setMessage(
                "Grupa je promenjena. Prethodne evidencije su sačuvane.",
              );
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Select
            label="Student"
            name="student"
            required
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
          >
            {options.students.map((student) => (
              <option key={student.id} value={student.id}>
                {fullName(student)} · {student.username}
              </option>
            ))}
          </Select>
          <Field
            label="Školska godina"
            value={year}
            onChange={(event) => setYear(event.target.value)}
            required
            pattern="[0-9]{4}/[0-9]{2}"
          />
          <Select
            key={`${studentId}-${year}`}
            label="Nova grupa"
            name="group"
            required
          >
            {availableGroups.map((group) => (
              <option key={group.code}>{group.code}</option>
            ))}
          </Select>
          <Button
            disabled={
              busy || !options.students.length || !availableGroups.length
            }
          >
            Premesti
          </Button>
        </form>
        {!!studentGroups.length && (
          <p className="text-sm">
            Trenutne grupe:{" "}
            {studentGroups.map((group) => group.group_code).join(", ")}. Menjaju
            se samo predmeti čiji raspored ima novu grupu.
          </p>
        )}
      </details>
      <Feedback error={error} message={message} />
    </Card>
  );
}
