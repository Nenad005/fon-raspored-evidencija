"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, QrCode } from "lucide-react";
import { googleCalendar } from "../lib/calendar";
import { localTime } from "../lib/dates";
import type { ClassRow } from "../lib/schedule";
import { fullName, type Person } from "./staff";
import {
  Button,
  Card,
  Feedback,
  Field,
  GuestBadge,
  Select,
  Status,
  request,
  useData,
  useNow,
} from "./shared";
import { secondaryButton } from "./ui-styles";

type Student = Person & {
  username: string;
  group_code: string | null;
  status: string;
  last_reason: string | null;
  guest: boolean;
  linked: boolean;
};
type Change = {
  studentId: number;
  previous: string;
  status: string;
  reason: string;
};
type Qr = { url: string; image: string; expiresAt: number };

export function ModerationClass({ id }: { id: string }) {
  const router = useRouter();
  const detail = useData<{ item: ClassRow; serverNow: number }>(
    `/api/classes/${id}`,
  );
  const roster = useData<Student[]>(
    detail.data ? `/api/classes/${id}/attendance` : null,
  );
  const item = detail.data?.item;
  const now = useNow(detail.data?.serverNow);
  const mode = !item
    ? "loading"
    : item.cancelled
      ? "cancelled"
      : now < item.start_at
        ? "future"
        : now < item.end_at
          ? "active"
          : "past";
  const [drafts, setDrafts] = useState<Record<number, Change>>({});
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [qr, setQr] = useState<Qr | null>(null);
  const [showQr, setShowQr] = useState(false);
  const reviewPanel = useRef<HTMLDivElement>(null);
  const changes = Object.values(drafts).filter(
    (entry) => entry.status !== entry.previous,
  );
  useEffect(() => {
    roster.refresh();
  }, [mode, roster.refresh]);
  useEffect(() => {
    if (review)
      reviewPanel.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  }, [review]);
  useEffect(() => {
    const timer = setInterval(() => {
      detail.refresh();
      if (mode === "active") roster.refresh();
    }, 5000);
    return () => clearInterval(timer);
  }, [detail.refresh, roster.refresh, mode]);
  useEffect(() => {
    if (!changes.length) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes.length]);

  async function act(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      roster.refresh();
      detail.refresh();
      setBusy(false);
    }
  }

  function edit(student: Student, field: "status" | "reason", value: string) {
    setReview(false);
    setDrafts((previous) => ({
      ...previous,
      [student.id]: {
        ...(previous[student.id] ?? {
          studentId: student.id,
          previous: student.status,
          status: student.status,
          reason: "",
        }),
        [field]: value,
      },
    }));
  }

  return (
    <div className="grid gap-5">
      <Link
        href="/moderacija"
        className="w-fit text-sm text-muted hover:underline"
        onClick={(event) => {
          if (changes.length && !window.confirm("Odbaci nesačuvane izmene?"))
            event.preventDefault();
        }}
      >
        ← Svi moji časovi
      </Link>
      <Feedback error={error || detail.error || roster.error} />
      {!item && !detail.error && <p role="status">Učitavanje časa…</p>}
      {item && (
        <>
          <header className="grid gap-2">
            <h1>{item.subject}</h1>
            <p className="m-0 text-muted">
              {item.kind === "P" ? "Predavanje" : "Vežbe"} · {item.date} ·{" "}
              {localTime(new Date(item.start_at))}–
              {localTime(new Date(item.end_at))} · {item.room}
            </p>
            <p className="m-0 text-sm">
              Grupe: {item.groups || "Nema dodeljenih grupa"}
            </p>
            <strong className="text-sm">
              {
                {
                  active: "Čas je u toku",
                  past: "Čas je završen",
                  future: "Predstojeći čas",
                  cancelled: "Čas je otkazan",
                  loading: "",
                }[mode]
              }
            </strong>
          </header>
          {mode === "future" && (
            <Card>
              <p>
                Spisak je dostupan za pregled. Evidentiranje prisustva biće
                omogućeno kada čas počne.
              </p>
              <a
                className={secondaryButton}
                href={googleCalendar(item)}
                target="_blank"
                rel="noreferrer"
              >
                <CalendarPlus size={17} /> Dodaj u Google kalendar
              </a>
            </Card>
          )}
          {mode === "cancelled" && (
            <p className="text-muted">
              Za otkazani čas nije moguće evidentirati prisustvo.
            </p>
          )}
          {mode === "active" && (
            <Card title="Prijava putem QR koda">
              <p className="text-sm text-muted">
                Prikaži kod studentima u učionici. Prijava zahteva studentski
                nalog i upis na predmet; student iz druge grupe biće označen sa
                „Nije njegov termin“.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy}
                  onClick={() => {
                    if (qr) {
                      setShowQr(!showQr);
                      return;
                    }
                    void act(async () => {
                      setQr(await request<Qr>(`/api/classes/${id}/qr`, "POST"));
                      setShowQr(true);
                    });
                  }}
                >
                  <QrCode size={17} />{" "}
                  {qr && showQr ? "Sakrij QR kod" : "Prikaži QR kod"}
                </Button>
                {qr && (
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        setQr(
                          await request<Qr>(`/api/classes/${id}/qr`, "POST"),
                        );
                        setShowQr(true);
                      })
                    }
                  >
                    Generiši novi kod
                  </Button>
                )}
              </div>
              {qr && showQr && now < qr.expiresAt && (
                <div className="mt-4 grid justify-items-center gap-3 rounded-xl bg-white p-4 text-center text-black">
                  {/* QR is generated locally on the server; no student data is sent to an external service. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qr.image}
                    width={480}
                    height={480}
                    className="h-auto w-full max-w-[480px]"
                    alt={`QR prijava za ${item.subject}`}
                  />
                  <strong>Skeniraj za prijavu prisustva</strong>
                  <p className="m-0 text-sm">
                    Važi do {localTime(new Date(qr.expiresAt))}. Novi kod
                    poništava prethodni.
                  </p>
                </div>
              )}
            </Card>
          )}
          <Card
            title={`Studenti${roster.data ? ` (${roster.data.length})` : ""}`}
          >
            {mode === "active" && (
              <p className="text-sm text-muted">
                Klik na „Prisutan“ odmah čuva prisustvo. Tabela se osvežava
                posle akcije i svakih 5 sekundi.
              </p>
            )}
            {mode === "past" && (
              <p className="text-sm text-muted">
                Izmeni statuse i navedi komentar za svaku promenu, pa pregledaj
                i potvrdi sve izmene zajedno.
              </p>
            )}
            {!roster.data && !roster.error && (
              <p role="status">Učitavanje studenata…</p>
            )}
            {roster.data?.length === 0 && (
              <p>Nema studenata dodeljenih ovom terminu.</p>
            )}
            {!!roster.data?.length && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="p-2">Student</th>
                      <th className="p-2">Grupa</th>
                      <th className="p-2">Prisustvo</th>
                      {(mode === "active" || mode === "past") && (
                        <th className="p-2">
                          {mode === "active"
                            ? "Evidentiraj"
                            : "Izmena i komentar"}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {roster.data.map((student) => (
                      <tr
                        key={student.id}
                        className="border-b border-border align-top"
                      >
                        <td className="p-2">
                          <strong>{fullName(student)}</strong>
                          <small className="block text-muted">
                            {student.username}
                          </small>
                          {student.last_reason && (
                            <small className="block max-w-60 text-muted">
                              Poslednja izmena: {student.last_reason}
                            </small>
                          )}
                        </td>
                        <td className="p-2">{student.group_code || "—"}</td>
                        <td className="p-2">
                          <div className="flex flex-wrap gap-1">
                            <Status
                              value={
                                mode === "active" &&
                                student.status === "scheduled"
                                  ? "waiting"
                                  : student.status
                              }
                            />
                            {student.guest && <GuestBadge />}
                          </div>
                        </td>
                        {mode === "active" && (
                          <td className="p-2">
                            <Button
                              disabled={
                                busy ||
                                student.status === "present" ||
                                student.status === "elsewhere"
                              }
                              onClick={() =>
                                void act(async () => {
                                  await request(
                                    `/api/classes/${id}/attendance`,
                                    "POST",
                                    { studentId: student.id },
                                  );
                                })
                              }
                            >
                              {student.status === "present" ||
                              student.status === "elsewhere"
                                ? "Evidentiran"
                                : "Prisutan"}
                            </Button>
                          </td>
                        )}
                        {mode === "past" && student.linked && (
                          <td className="p-2 text-muted">
                            Povezano sa drugim terminom
                          </td>
                        )}
                        {mode === "past" && !student.linked && (
                          <td className="min-w-64 p-2">
                            <div className="grid gap-2">
                              <Select
                                label={`Status · ${student.username}`}
                                disabled={busy || review}
                                value={
                                  drafts[student.id]?.status ?? student.status
                                }
                                onChange={(event) =>
                                  edit(student, "status", event.target.value)
                                }
                              >
                                <option value="present">Prisutan</option>
                                <option value="absent">Odsutan</option>
                              </Select>
                              <Field
                                label={`Komentar · ${student.username}`}
                                disabled={busy || review}
                                maxLength={300}
                                placeholder="Obavezan za promenu statusa"
                                value={drafts[student.id]?.reason ?? ""}
                                onChange={(event) =>
                                  edit(student, "reason", event.target.value)
                                }
                              />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {mode === "past" && !review && (
              <Button
                className="mt-4"
                disabled={busy || !changes.length}
                onClick={() => {
                  if (changes.some((entry) => !entry.reason.trim())) {
                    setError("Navedi komentar za svaku promenu statusa.");
                    return;
                  }
                  setError("");
                  setReview(true);
                }}
              >
                Sačuvaj · {changes.length} izmena
              </Button>
            )}
          </Card>
          {mode === "past" && review && (
            <div ref={reviewPanel} className="scroll-mt-24">
              <Card title="Potvrda izmena">
                <p>Izmene još nisu sačuvane. Proveri pregled i potvrdi upis.</p>
                <ul className="grid gap-3">
                  {changes.map((change) => {
                    const student = roster.data?.find(
                      (entry) => entry.id === change.studentId,
                    );
                    return (
                      <li
                        key={change.studentId}
                        className="rounded-lg border border-border p-3"
                      >
                        <strong>
                          {student
                            ? `${fullName(student)} · ${student.username}`
                            : change.studentId}
                        </strong>
                        <div className="my-2 flex items-center gap-2">
                          <Status value={change.previous} /> →{" "}
                          <Status value={change.status} />
                        </div>
                        <p className="m-0 break-words">{change.reason}</p>
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await request(
                          `/api/classes/${id}/attendance`,
                          "PATCH",
                          { changes },
                        );
                        setDrafts({});
                        router.push("/moderacija");
                      })
                    }
                  >
                    {busy ? "Čuvanje…" : "Potvrdi i sačuvaj"}
                  </Button>
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() => setReview(false)}
                  >
                    Nazad na izmene
                  </Button>
                  <Button
                    secondary
                    disabled={busy}
                    onClick={() => {
                      setReview(false);
                      setDrafts({});
                      roster.refresh();
                    }}
                  >
                    Odbaci izmene i osveži
                  </Button>
                </div>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
