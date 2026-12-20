"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CalendarRange, ChartNoAxesCombined, LogOut, Moon, Settings2, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import type { User } from "../lib/http";
import { request, useData } from "./shared";

export function Navigation() {
  const path = usePathname();
  const { data } = useData<User | null>(`/api/me?optional&path=${encodeURIComponent(path)}`);
  const { resolvedTheme, setTheme } = useTheme();
  const links = data ? {
    student: [{ href: "/raspored", name: "Raspored", Icon: CalendarRange }, { href: "/profil", name: "Profil", Icon: UserRound }],
    moderator: [{ href: "/moderacija", name: "Moji predmeti", Icon: CalendarRange }],
    admin: [{ href: "/admin", name: "Administracija", Icon: Settings2 }, { href: "/statistika", name: "Statistika", Icon: ChartNoAxesCombined }],
  }[data.role] : [];
  return <nav aria-label="Glavna navigacija">
    {data && [...links, { href: "/kalendar", name: "Kalendar", Icon: CalendarDays }].map(({ href, name, Icon }) =>
      <Link key={href} href={href} className="nav-link" aria-current={path === href ? "page" : undefined}
        aria-label={name} title={name}><Icon size={17} /><span>{name}</span></Link>)}
    <button type="button" className="icon-button theme-button" aria-label="Promeni temu" title="Promeni temu"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={17} className="theme-sun" /><Moon size={17} className="theme-moon" />
    </button>
    {data ? <button type="button" className="icon-button" aria-label="Odjava" title="Odjava" onClick={async () => {
      try {
        await request("/api/auth/logout", "POST");
        window.location.assign("/");
      } catch { window.alert("Odjava nije uspela. Pokušaj ponovo."); }
    }}><LogOut size={17} /></button> :
      <Link className="button nav-login" href="/prijava">Prijava</Link>}
  </nav>;
}
