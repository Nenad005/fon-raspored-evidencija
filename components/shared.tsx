"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
} from "react";
import { panel, primaryButton, secondaryButton } from "./ui-styles";

const fieldLabel = "grid min-w-0 gap-1.5 text-[0.82rem] font-semibold";
const fieldControl =
  "min-h-[38px] min-w-0 max-w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm font-normal text-foreground";

export async function request<T>(
  url: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    cache: "no-store",
    ...(method !== "GET"
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data ?? {}),
        }
      : {}),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error ?? "Zahtev nije uspeo.");
  return json as T;
}

export function useData<T>(url: string | null) {
  const [result, setResult] = useState<{
    url: string;
    data: T | null;
    error: string;
  }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (url)
      request<T>(url)
        .then((value) => {
          if (active) setResult({ url, data: value, error: "" });
        })
        .catch((err: Error) => {
          if (active) setResult({ url, data: null, error: err.message });
        });
    return () => {
      active = false;
    };
  }, [url, revision]);
  return {
    data: result?.url === url ? result.data : null,
    error: result?.url === url ? result.error : "",
    refresh: useCallback(() => setRevision((value) => value + 1), []),
  };
}

export function useNow(serverNow?: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const offset = serverNow === undefined ? 0 : serverNow - Date.now();
    const tick = () => setNow(Date.now() + offset);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [serverNow]);
  return now;
}

export function Button({
  secondary,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return (
    <button
      {...props}
      className={`${secondary ? secondaryButton : primaryButton} ${className}`}
    />
  );
}

export function Field({
  label,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={`${fieldLabel} ${className}`}>
      {label}
      <input className={fieldControl} {...props} />
    </label>
  );
}

export function Select({
  label,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className={fieldLabel}>
      {label}
      <select className={fieldControl} {...props}>
        {children}
      </select>
    </label>
  );
}

export function Card({
  children,
  title,
}: {
  children: ReactNode;
  title?: string;
}) {
  return (
    <section className={`${panel} p-3.5 sm:p-[19px]`}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function Feedback({
  error,
  message,
}: {
  error?: string;
  message?: string;
}) {
  return (
    <>
      {error && (
        <p className="text-danger-foreground" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="text-success-foreground" role="status">
          {message}
        </p>
      )}
    </>
  );
}

export const statuses: Record<string, string> = {
  scheduled: "Zakazano",
  present: "Prisutan",
  absent: "Odsutan",
  cancelled: "Otkazano",
  waiting: "Čeka prijavu",
  elsewhere: "Prisustvovao u drugom terminu",
};

export function GuestBadge() {
  return (
    <span className="inline-block rounded-full border border-border px-2.5 py-1 text-xs whitespace-nowrap text-muted">
      Nije njegov termin
    </span>
  );
}

export function Status({ value }: { value: string }) {
  const color =
    value === "present" || value === "elsewhere"
      ? "bg-success text-success-foreground"
      : value === "absent" || value === "cancelled"
        ? "bg-danger text-danger-foreground"
        : "bg-secondary text-muted";
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-1 text-xs whitespace-nowrap ${color}`}
    >
      {statuses[value] ?? value}
    </span>
  );
}
