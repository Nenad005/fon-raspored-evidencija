"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, LogIn } from "lucide-react";
import type { User } from "../lib/http";
import { Button, Card, Feedback, Field, request } from "./shared";
import { iconTile } from "./ui-styles";
import { attendanceReturn, homePath } from "../lib/auth-return";

export function AuthForm({
  activation = false,
  returnTo = "",
}: {
  activation?: boolean;
  returnTo?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = attendanceReturn(returnTo);
  return (
    <div className="mx-auto grid max-w-[410px] gap-6 pt-2 sm:pt-3">
      <div className="text-center">
        <span className={iconTile}>
          {activation ? <KeyRound size={22} /> : <LogIn size={22} />}
        </span>
        <h1 className="mt-3">{activation ? "Aktivacija naloga" : "Prijava"}</h1>
        <p className="mt-2 mb-0 text-sm text-muted">
          {activation
            ? "Upotrebi jednokratni kod i postavi svoju lozinku."
            : next
              ? "Prijavi se studentskim nalogom. Nakon prijave prisustvo će biti automatski evidentirano."
              : "Pristupi rasporedu i evidenciji prisustva."}
        </p>
      </div>
      <Card>
        <form
          className="grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = Object.fromEntries(new FormData(event.currentTarget));
            setBusy(true);
            setError("");
            try {
              await request(
                `/api/auth/${activation ? "register" : "login"}`,
                "POST",
                form,
              );
              const user = await request<User>("/api/me");
              window.location.assign(next || homePath(user.role));
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field
            label="Broj indeksa ili korisničko ime"
            name="username"
            autoComplete="username"
            required
          />
          <Field
            label={activation ? "Jednokratni aktivacioni kod" : "Lozinka"}
            name="password"
            type="password"
            autoComplete={activation ? "off" : "current-password"}
            required
          />
          {activation && (
            <Field
              label="Nova lozinka (najmanje 10 znakova)"
              name="newPassword"
              type="password"
              minLength={10}
              maxLength={72}
              autoComplete="new-password"
              required
            />
          )}
          <Feedback error={error} />
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy}>
              {activation ? "Aktiviraj" : "Prijavi se"}
            </Button>
            <Link
              className="text-sm hover:underline"
              href={
                (activation ? "/prijava" : "/aktivacija") +
                (next ? `?next=${encodeURIComponent(next)}` : "")
              }
            >
              {activation ? "Već imaš nalog?" : "Prvi pristup?"}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}
