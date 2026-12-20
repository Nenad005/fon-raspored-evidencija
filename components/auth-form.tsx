"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, LogIn } from "lucide-react";
import type { User } from "../lib/http";
import { Button, Card, Feedback, Field, request } from "./shared";

export function AuthForm({ activation = false }: { activation?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="center-page auth-page"><div className="page-heading">
    <span className="icon-tile">{activation ? <KeyRound size={22} /> : <LogIn size={22} />}</span>
    <h1>{activation ? "Aktivacija naloga" : "Prijava"}</h1>
    <p>{activation ? "Upotrebi jednokratni kod i postavi svoju lozinku." : "Pristupi rasporedu i evidenciji prisustva."}</p>
  </div>
    <Card><form className="stack" onSubmit={async (event) => {
      event.preventDefault();
      const form = Object.fromEntries(new FormData(event.currentTarget));
      setBusy(true);
      setError("");
      try {
        await request(`/api/auth/${activation ? "register" : "login"}`, "POST", form);
        const user = await request<User>("/api/me");
        window.location.assign({ admin: "/admin", moderator: "/moderacija", student: "/raspored" }[user.role]);
      } catch (err) {
        setError((err as Error).message);
      } finally { setBusy(false); }
    }}>
      <Field label="Broj indeksa ili korisničko ime" name="username" autoComplete="username" required />
      <Field label={activation ? "Jednokratni aktivacioni kod" : "Lozinka"} name="password" type="password"
        autoComplete={activation ? "off" : "current-password"} required />
      {activation && <Field label="Nova lozinka (najmanje 10 znakova)" name="newPassword" type="password"
        minLength={10} maxLength={72} autoComplete="new-password" required />}
      <Feedback error={error} />
      <div className="row"><Button disabled={busy}>{activation ? "Aktiviraj" : "Prijavi se"}</Button>
        <Link href={activation ? "/prijava" : "/aktivacija"}>{activation ? "Već imaš nalog?" : "Prvi pristup?"}</Link></div>
    </form></Card>
  </div>;
}
