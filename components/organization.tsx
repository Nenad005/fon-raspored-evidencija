"use client";

import { useState } from "react";
import { academicYear, localDate } from "../lib/dates";
import { fullName, type Person } from "./staff";
import {
  Button,
  Card,
  Feedback,
  Field,
  Select,
  request,
  useData,
} from "./shared";
import { GroupPicker, type SubjectGroup } from "./group-picker";

type Teacher = Person & { username: string };
type Slot = {
  id: number;
  kind: string;
  weekday: number;
  start_time: string;
  duration: number;
  room: string;
  groups: { group_code: string }[];
  date_from: string;
  date_to: string;
};
type Data = {
  admin: boolean;
  subjects: { id: number; name: string; semester: string }[];
  subject?: Data["subjects"][number];
  team?: { user_id: number; profesor: boolean; user: Teacher }[];
  teachers?: Teacher[];
  groups?: SubjectGroup[];
  slots?: Slot[];
  rule?: {
    minimum_percent_p: number | null;
    minimum_percent_v: number | null;
  } | null;
  period?: { date_from: string; date_to: string } | null;
};
const days = [
  "",
  "Ponedeljak",
  "Utorak",
  "Sreda",
  "Četvrtak",
  "Petak",
  "Subota",
  "Nedelja",
];

export function Organization({ initialYear }: { initialYear?: string }) {
  const [yearInput, setYearInput] = useState(
    initialYear ?? academicYear(localDate()),
  );
  const [year, setYear] = useState(yearInput);
  const [subject, setSubject] = useState("");
  const data = useData<Data>(
    `/api/organization?academicYear=${encodeURIComponent(year)}&subject=${subject}`,
  );
  return (
    <div className="grid gap-6">
      <header>
        <h1>Organizacija nastave</h1>
        <p className="text-muted">
          Nastavni tim, nedeljni termini i pravila izabranog predmeta i školske
          godine.
        </p>
      </header>
      <Card title="Izbor predmeta">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setYear(yearInput);
            setSubject("");
          }}
        >
          <Field
            label="Školska godina"
            value={yearInput}
            onChange={(event) => setYearInput(event.target.value)}
            placeholder="2026/27"
            required
            pattern="[0-9]{4}/[0-9]{2}"
          />
          <Button>Prikaži godinu</Button>
          <Select
            label="Predmet"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          >
            <option value="">Izaberi predmet</option>
            {data.data?.subjects.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} · {item.semester}
              </option>
            ))}
          </Select>
        </form>
        <p className="text-sm text-muted">
          Kontekst: {year}. Semestar je svojstvo predmeta, ne dodatno
          ovlašćenje.
        </p>
      </Card>
      <Feedback error={data.error} />
      {data.data?.subject && (
        <SubjectOrganization
          key={`${year}-${subject}`}
          data={data.data}
          year={year}
          refresh={data.refresh}
        />
      )}
    </div>
  );
}

function SubjectOrganization({
  data,
  year,
  refresh,
}: {
  data: Data;
  year: string;
  refresh: () => void;
}) {
  const subject = data.subject!;
  const context = { subjectId: subject.id, academicYear: year };
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Slot | null | undefined>();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [slotKind, setSlotKind] = useState<"P" | "V">("P");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const availableGroups =
    data.groups?.filter((group) => group.kinds.includes(slotKind)) ?? [];

  function openSlot(slot: Slot | null) {
    setEditing(slot);
    setWarnings([]);
    setError("");
    const kind = slot?.kind === "V" ? "V" : "P";
    setSlotKind(kind);
    const allowed = new Set(
      data.groups
        ?.filter((group) => group.kinds.includes(kind))
        .map((group) => group.code),
    );
    setSelectedGroups(
      slot?.groups
        .map((group) => group.group_code)
        .filter((code) => allowed.has(code)) ?? [],
    );
  }

  async function save(url: string, method: string, value: unknown) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await request(url, method, value);
      if (url.endsWith("/rules")) {
        window.localStorage.setItem(
          "fon-attendance-rules-updated",
          String(Date.now()),
        );
      }
      refresh();
      setMessage("Promena je sačuvana.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Feedback error={error} message={message} />
      <Card title="Nastavni tim">
        <div className="grid gap-2">
          {data.team?.map((item) => (
            <div
              key={item.user_id}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2"
            >
              <span>
                {fullName(item.user)} ·{" "}
                <strong>{item.profesor ? "Profesor" : "Asistent"}</strong>
              </span>
              <Button
                secondary
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(`Ukloniti dodelu: ${fullName(item.user)}?`)
                  )
                    void save("/api/organization/team", "DELETE", {
                      ...context,
                      userId: item.user_id,
                    });
                }}
              >
                Ukloni dodelu
              </Button>
            </div>
          ))}
          {!data.team?.length && (
            <p>Nema angažovanih nastavnika za ovu godinu.</p>
          )}
        </div>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void save("/api/organization/team", "POST", {
              ...context,
              userId: Number(form.get("user")),
              profesor: data.admin || form.get("permission") === "profesor",
            });
          }}
        >
          <Select label="Nastavnik" name="user" required>
            <option value="">Izaberi nastavnika</option>
            {data.teachers?.map((item) => (
              <option key={item.id} value={item.id}>
                {fullName(item)} · {item.username}
              </option>
            ))}
          </Select>
          {!data.admin && (
            <Select label="Ovlašćenje" name="permission">
              <option value="asistent">Asistent</option>
              <option value="profesor">Profesor</option>
            </Select>
          )}
          <Button disabled={busy}>
            Dodeli {data.admin ? "profesora" : "nastavnika"}
          </Button>
        </form>
        {data.admin && (
          <small>
            Administrator postavlja profesore. Profesor zatim može dodavati
            profesore i asistente.
          </small>
        )}
      </Card>
      <Card title="Fond i tipovi nastave">
        <p>
          {subject.name} · {subject.semester} semestar · {year}
        </p>
        <ul>
          <li>Predavanja (P): 2 nastavna časa nedeljno.</li>
          <li>Vežbe (V): 2 nastavna časa nedeljno.</li>
        </ul>
        <small>
          Fond je isti za sve predmete. Termini različitih grupa ne sabiraju se
          u fond.
        </small>
      </Card>
      <Card title="Termini po grupama">
        <p className="text-sm text-muted">
          Izmene i uklanjanje utiču samo na buduće instance. Održani časovi i
          prethodne evidencije ostaju sačuvani.
        </p>
        {data.slots?.map((slot) => (
          <div
            key={slot.id}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
          >
            <div>
              <strong>
                {slot.kind === "P" ? "Predavanja" : "Vežbe"} ·{" "}
                {days[slot.weekday]} {slot.start_time} · {slot.duration} min
              </strong>
              <p className="mb-0 text-sm">
                {slot.groups.map((group) => group.group_code).join(", ")} ·{" "}
                {slot.room}
              </p>
              <small>
                {slot.date_from} — {slot.date_to}
              </small>
            </div>
            <div className="flex gap-2">
              <Button secondary onClick={() => openSlot(slot)}>
                Izmeni
              </Button>
              <Button
                secondary
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Ukloniti buduće instance ovog nedeljnog termina?",
                    )
                  )
                    void save("/api/organization/slots", "DELETE", {
                      ...context,
                      id: slot.id,
                    });
                }}
              >
                Ukloni buduće termine
              </Button>
            </div>
          </div>
        ))}
        {!data.slots?.length && <p>Nema nedeljnih termina.</p>}
        <Button secondary onClick={() => openSlot(null)}>
          Dodaj nedeljni termin
        </Button>
        {editing !== undefined && (
          <form
            key={editing?.id ?? "new"}
            className="mt-4 grid gap-3"
            onChange={() => setWarnings([])}
            onSubmit={async (event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              if (!selectedGroups.length) {
                setError("Izaberi bar jednu grupu za ovaj termin.");
                return;
              }
              setBusy(true);
              setError("");
              setMessage("");
              try {
                const result = (await request(
                  "/api/organization/slots",
                  "POST",
                  {
                    ...context,
                    ...(editing ? { id: editing.id } : {}),
                    kind: form.get("kind"),
                    weekday: Number(form.get("weekday")),
                    start: form.get("start"),
                    duration: Number(form.get("duration")),
                    groups: selectedGroups,
                    room: form.get("room"),
                    from: form.get("from"),
                    to: form.get("to"),
                    confirmConflicts: warnings.length > 0,
                  },
                )) as { saved: boolean; warnings: string[] };
                if (!result.saved) setWarnings(result.warnings);
                else {
                  setEditing(undefined);
                  setWarnings([]);
                  refresh();
                  setMessage("Nedeljni termin je sačuvan.");
                }
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="flex flex-wrap items-end gap-3">
              <Select
                label="Tip nastave"
                name="kind"
                value={slotKind}
                onChange={(event) => {
                  const kind = event.target.value as "P" | "V";
                  setSlotKind(kind);
                  const allowed = new Set(
                    data.groups
                      ?.filter((group) => group.kinds.includes(kind))
                      .map((group) => group.code),
                  );
                  setSelectedGroups((selected) =>
                    selected.filter((code) => allowed.has(code)),
                  );
                }}
              >
                <option value="P">Predavanja · 2 časa</option>
                <option value="V">Vežbe · 2 časa</option>
              </Select>
              <Select
                label="Dan"
                name="weekday"
                defaultValue={editing?.weekday ?? 1}
              >
                {days.slice(1).map((day, index) => (
                  <option key={day} value={index + 1}>
                    {day}
                  </option>
                ))}
              </Select>
              <Field
                label="Početak"
                name="start"
                type="time"
                required
                defaultValue={editing?.start_time ?? "10:15"}
              />
              <Field
                label="Trajanje sa pauzom (min)"
                name="duration"
                type="number"
                min={90}
                max={120}
                required
                defaultValue={editing?.duration ?? 105}
              />
              <Field
                label="Prostorija"
                name="room"
                required
                defaultValue={editing?.room ?? ""}
              />
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <Field
                label="Od datuma"
                name="from"
                type="date"
                required
                defaultValue={
                  editing?.date_from ?? data.period?.date_from ?? ""
                }
              />
              <Field
                label="Do datuma"
                name="to"
                type="date"
                required
                defaultValue={editing?.date_to ?? data.period?.date_to ?? ""}
              />
            </div>
            <GroupPicker
              groups={availableGroups}
              selected={selectedGroups}
              disabled={busy}
              onChange={(groups) => {
                setSelectedGroups(groups);
                setWarnings([]);
              }}
            />
            {!data.period && (
              <p className="text-sm">
                Nastavni period nije unet za ovu godinu. Unesi datume za
                semestar predmeta.
              </p>
            )}
            {!!warnings.length && (
              <div role="alert">
                <strong>Upozorenja na preklapanje</strong>
                <ul>
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
                <p>
                  Proveri termine. Ponovni klik izričito potvrđuje čuvanje
                  uprkos navedenim preklapanjima.
                </p>
              </div>
            )}
            <div className="flex gap-2">
              <Button disabled={busy || !availableGroups.length}>
                {warnings.length
                  ? "Potvrdi uprkos preklapanjima"
                  : "Sačuvaj nedeljni termin"}
              </Button>
              <Button
                secondary
                type="button"
                onClick={() => {
                  setEditing(undefined);
                  setWarnings([]);
                }}
              >
                Zatvori
              </Button>
            </div>
          </form>
        )}
      </Card>
      <Card title="Minimum prisustva">
        <p className="text-sm">
          Procenat planiranih termina studenta, odvojeno za P i V. Prazno ili 0
          znači da prisustvo nije obavezno.
        </p>
        {data.admin ? (
          <>
            <p>
              Predavanja:{" "}
              {data.rule?.minimum_percent_p
                ? `${data.rule.minimum_percent_p}%`
                : "Bez obaveznog prisustva"}{" "}
              · Vežbe:{" "}
              {data.rule?.minimum_percent_v
                ? `${data.rule.minimum_percent_v}%`
                : "Bez obaveznog prisustva"}
            </p>
            <small>
              Administrator ima samo pregled. Pravila menja profesor na
              predmetu.
            </small>
          </>
        ) : (
          <form
            key={`${data.rule?.minimum_percent_p}-${data.rule?.minimum_percent_v}`}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              const value = (key: string) =>
                form.get(key) === "" ? null : Number(form.get(key));
              void save("/api/organization/rules", "PATCH", {
                ...context,
                minimumP: value("p"),
                minimumV: value("v"),
              });
            }}
          >
            <Field
              label="Predavanja (%)"
              name="p"
              type="number"
              min={0}
              max={100}
              defaultValue={data.rule?.minimum_percent_p ?? ""}
            />
            <Field
              label="Vežbe (%)"
              name="v"
              type="number"
              min={0}
              max={100}
              defaultValue={data.rule?.minimum_percent_v ?? ""}
            />
            <Button disabled={busy}>Sačuvaj minimume</Button>
          </form>
        )}
      </Card>
    </>
  );
}
