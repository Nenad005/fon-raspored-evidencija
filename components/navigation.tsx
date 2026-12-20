"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "../lib/http";
import { Button, request, useData } from "./shared";

export function Navigation() {
  const path = usePathname();
  const { data } = useData<User>(`/api/me?path=${encodeURIComponent(path)}`);
  return <nav aria-label="Glavna navigacija">
    {!data && <Link href="/prijava">Prijava</Link>}
    {data?.role === "student" && <><Link href="/raspored">Raspored</Link><Link href="/profil">Moj profil</Link></>}
    {data?.role === "moderator" && <Link href="/moderacija">Moji predmeti</Link>}
    {data?.role === "admin" && <><Link href="/admin">Administracija</Link><Link href="/statistika">Statistika</Link></>}
    {data && <><Link href="/kalendar">Kalendar</Link><Button secondary onClick={async () => {
      await request("/api/auth/logout", "POST");
      window.location.assign("/");
    }}>Odjava</Button></>}
  </nav>;
}
