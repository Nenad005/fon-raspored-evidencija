"use client";

import { useEffect, useState } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export async function request<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch(url, {
    method, cache: "no-store",
    ...(method !== "GET" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data ?? {}) } : {}),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error ?? "Zahtev nije uspeo.");
  return json as T;
}

export function useData<T>(url: string | null) {
  const [result, setResult] = useState<{ url: string; data: T | null; error: string }>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (url) request<T>(url).then((value) => {
      if (active) setResult({ url, data: value, error: "" });
    }).catch((err: Error) => { if (active) setResult({ url, data: null, error: err.message }); });
    return () => { active = false; };
  }, [url, revision]);
  return {
    data: result?.url === url ? result.data : null,
    error: result?.url === url ? result.error : "",
    refresh: () => setRevision((value) => value + 1),
  };
}

export function Button({ secondary, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { secondary?: boolean }) {
  return <button {...props} className={`button${secondary ? " secondary" : ""}`} />;
}

export function Field({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="field">{label}<input {...props} /></label>;
}

export function Select({ label, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return <label className="field">{label}<select {...props}>{children}</select></label>;
}

export function Card({ children, title }: { children: ReactNode; title?: string }) {
  return <section className="card">{title && <h2>{title}</h2>}{children}</section>;
}

export function Feedback({ error, message }: { error?: string; message?: string }) {
  return <>{error && <p className="error" role="alert">{error}</p>}
    {message && <p className="success" role="status">{message}</p>}</>;
}

export const statuses: Record<string, string> = {
  scheduled: "Zakazano", present: "Prisutan", absent: "Odsutan",
  cancelled: "Otkazano", unrecorded: "Nije evidentirano",
};

export function Status({ value }: { value: string }) {
  return <span className={`badge ${value}`}>{statuses[value] ?? value}</span>;
}
