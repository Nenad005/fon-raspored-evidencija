"use client";

import { useEffect, useState } from "react";
import type { User } from "../../lib/http";
import {
  Button,
  Card,
  Feedback,
  Field,
  request,
  useData,
} from "../../components/shared";

type HistoryRow = {
  academic_year: string;
  source: string;
  name: string;
  scheduled: number;
  minimum_percent_p: number | null;
  minimum_percent_v: number | null;
  lectures: {
    planned: number;
    required: number;
    percentage: number | null;
    meetsMinimum: boolean | null;
  };
  exercises: HistoryRow["lectures"];
  present_p: number;
  present_v: number;
  absences: number;
};

export default function Page() {
  const profile = useData<User>("/api/me");
  const history = useData<HistoryRow[]>(
    profile.data?.role === "student" ? "/api/history" : null,
  );
  useEffect(() => {
    if (profile.data?.role !== "student") return;
    const refresh = () => history.refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [profile.data?.role, history.refresh]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const years = [...new Set(history.data?.map((row) => row.academic_year))];
  const groupYear = profile.data?.groups?.[0]?.academic_year;
  const groups = profile.data?.groups
    ?.filter((group) => group.academic_year === groupYear)
    .map((group) => group.group_code)
    .join(", ");
  return (
    <div className="grid gap-4">
      <h1>Moj profil</h1>
      <Feedback
        error={profile.error || history.error || error}
        message={message}
      />
      {profile.data && (
        <Card title={`${profile.data.first_name} ${profile.data.last_name}`}>
          <p>
            {profile.data.username} ·{" "}
            {groups ? `Grupe ${groupYear}: ${groups}` : "Grupa nije dodeljena"}
          </p>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const email = new FormData(event.currentTarget).get("email");
              setBusy(true);
              setError("");
              setMessage("");
              try {
                await request("/api/me", "PATCH", { email });
                profile.refresh();
                setMessage("Profil je sačuvan.");
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field
              label="Kontakt e-mail"
              type="email"
              name="email"
              defaultValue={profile.data.email}
            />
            <Button disabled={busy}>Sačuvaj</Button>
          </form>
        </Card>
      )}
      <p className="text-muted">
        Grupe su izvedene iz FON rasporeda: zvanični raspon prezimena ili, gde
        ga nema, podela po prezimenu unutar godine i smera. Prisustvo u terminu
        druge grupe istog predmeta priznaje se umesto tvog termina te nedelje.
        Održan čas bez upisanog prisustva računa se kao odsustvo.
      </p>
      {years.map((year) => (
        <Card key={year} title={`Predmeti ${year}`}>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>Predmet</th>
                  <th>Prisustva P</th>
                  <th>Prisustva V</th>
                  <th>Odsustva</th>
                </tr>
              </thead>
              <tbody>
                {history.data
                  ?.filter((item) => item.academic_year === year)
                  .map((item) => (
                    <tr key={item.name}>
                      <td>
                        {item.name}
                        <br />
                        <small>
                          {item.source}
                          {!item.scheduled &&
                            " · Bez uvezenih termina za ovu grupu"}
                        </small>
                      </td>
                      <td>
                        {item.present_p}/{item.lectures.planned} (
                        {item.lectures.percentage ?? "—"}%)
                        <br />
                        <small>
                          {item.minimum_percent_p
                            ? `Minimum ${item.minimum_percent_p}% · potrebno ${item.lectures.required}`
                            : "Prisustvo nije obavezno"}
                        </small>
                      </td>
                      <td>
                        {item.present_v}/{item.exercises.planned} (
                        {item.exercises.percentage ?? "—"}%)
                        <br />
                        <small>
                          {item.minimum_percent_v
                            ? `Minimum ${item.minimum_percent_v}% · potrebno ${item.exercises.required}`
                            : "Prisustvo nije obavezno"}
                        </small>
                      </td>
                      <td>{item.scheduled ? item.absences : "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </div>
  );
}
