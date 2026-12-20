"use client";

import { useState } from "react";
import type { User } from "../../lib/http";
import { Button, Card, Feedback, Field, request, useData } from "../../components/shared";

type HistoryRow = {
  academic_year: string; source: string; name: string; scheduled: number;
  lecture_hours: number | null; exercise_hours: number | null;
  min_lectures: number | null; min_exercises: number | null;
  present_p: number; present_v: number; absences: number; unrecorded: number;
};

export default function Page() {
  const profile = useData<User>("/api/me");
  const history = useData<HistoryRow[]>(profile.data?.role === "student" ? "/api/history" : null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const years = [...new Set(history.data?.map((row) => row.academic_year))];
  return <div className="grid gap-4">
    <h1>Moj profil</h1>
    <Feedback error={profile.error || history.error || error} message={message} />
    {profile.data && <Card title={`${profile.data.first_name} ${profile.data.last_name}`}>
      <p>{profile.data.username} · Grupa: {profile.data.group_code ?? "nije dodeljena"}</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async (event) => {
        event.preventDefault();
        const email = new FormData(event.currentTarget).get("email");
        setBusy(true); setError(""); setMessage("");
        try { await request("/api/me", "PATCH", { email }); profile.refresh(); setMessage("Profil je sačuvan."); }
        catch (err) { setError((err as Error).message); }
        finally { setBusy(false); }
      }}>
        <Field label="Kontakt e-mail" type="email" name="email" defaultValue={profile.data.email} />
        <Button disabled={busy}>Sačuvaj</Button>
      </form>
    </Card>}
    <p className="text-muted">Outlook/Teams upisi dokazuju članstvo u predmetnoj grupi. Stariji časovi bez evidencije nisu izostanci.</p>
    {years.map((year) => <Card key={year} title={`Predmeti ${year}`}><div className="overflow-x-auto">
      <table><thead><tr><th>Predmet</th><th>Nedeljni fond P/V</th><th>Prisustva P</th><th>Prisustva V</th><th>Odsustva</th></tr></thead>
        <tbody>{history.data?.filter((item) => item.academic_year === year).map((item) => <tr key={item.name}>
          <td>{item.name}<br /><small>{item.source}{!item.scheduled && " · Bez uvezenih termina za ovu grupu"}</small></td>
          <td>{item.lecture_hours ?? "—"} / {item.exercise_hours ?? "—"}</td>
          <td>{item.scheduled ? item.present_p : "—"}<br /><small>{item.min_lectures === null ? "Minimum nije definisan" : `Minimum ${item.min_lectures}`}</small></td>
          <td>{item.scheduled ? item.present_v : "—"}<br /><small>{item.min_exercises === null ? "Minimum nije definisan" : `Minimum ${item.min_exercises}`}</small></td>
          <td>{item.scheduled ? item.absences : "—"}{item.unrecorded > 0 && <><br />
            <small>Nije evidentirano: {item.unrecorded}</small></>}</td>
        </tr>)}</tbody>
      </table>
    </div></Card>)}
  </div>;
}
