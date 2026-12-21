"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, Feedback, request } from "./shared";

export function AttendanceCheckIn({
  id,
  token,
}: {
  id: string;
  token: string;
}) {
  const [state, setState] = useState({
    busy: true,
    error: "",
    success: false,
    wrongRole: false,
  });
  const [guest, setGuest] = useState(false);
  const next = `/prisustvo/${id}/${token}`;
  const login = `/prijava?next=${encodeURIComponent(next)}`;
  const checkIn = useCallback(async () => {
    setState({ busy: true, error: "", success: false, wrongRole: false });
    try {
      const response = await fetch(`/api/classes/${id}/attendance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      if (response.status === 401) {
        window.location.replace(
          `/prijava?next=${encodeURIComponent(`/prisustvo/${id}/${token}`)}`,
        );
        return;
      }
      const value = await response.json();
      if (!response.ok) {
        setState({
          busy: false,
          error: value.error ?? "Prijava prisustva nije uspela.",
          success: false,
          wrongRole: value.error === "Nemaš dozvolu za ovu akciju.",
        });
        return;
      }
      setGuest(Boolean(value.guest));
      setState({ busy: false, error: "", success: true, wrongRole: false });
    } catch {
      setState({
        busy: false,
        error: "Nema veze sa serverom. Pokušaj ponovo dok čas traje.",
        success: false,
        wrongRole: false,
      });
    }
  }, [id, token]);
  useEffect(() => {
    void checkIn();
  }, [checkIn]);
  return (
    <div className="mx-auto max-w-lg">
      <Card title="Prijava prisustva">
        {state.busy && <p role="status">Evidentiranje prisustva…</p>}
        <Feedback
          error={state.error}
          message={
            state.success
              ? `Prisustvo je uspešno evidentirano.${guest ? " Ovo nije tvoj termin, pa je upisano kao prisustvo u drugom terminu." : ""}`
              : ""
          }
        />
        {state.success && (
          <Link href="/raspored" className="hover:underline">
            Otvori moj raspored →
          </Link>
        )}
        {!state.busy && state.error && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void checkIn()}>Pokušaj ponovo</Button>
            {state.wrongRole && (
              <Button
                secondary
                onClick={async () => {
                  try {
                    await request("/api/auth/logout", "POST");
                    window.location.assign(login);
                  } catch (err) {
                    setState((previous) => ({
                      ...previous,
                      error: (err as Error).message,
                    }));
                  }
                }}
              >
                Prijavi se drugim nalogom
              </Button>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
