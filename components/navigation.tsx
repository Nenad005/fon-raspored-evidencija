"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CalendarRange, ChartNoAxesCombined, LogOut, Moon, Settings2, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import type { User } from "../lib/http";
import { request, useData } from "./shared";
import { iconButton, primaryButton } from "./ui-styles";

export function Navigation() {
  const path = usePathname();
  const { data } = useData<User | null>(`/api/me?optional&path=${encodeURIComponent(path)}`);
  const { resolvedTheme, setTheme } = useTheme();
  const links = data ? {
    student: [{ href: "/raspored", name: "Raspored", Icon: CalendarRange }, { href: "/profil", name: "Profil", Icon: UserRound }],
    moderator: [{ href: "/moderacija", name: "Moji časovi", Icon: CalendarRange },
      ...(data.can_organize ? [{ href: "/organizacija", name: "Organizacija", Icon: Settings2 }] : []),
      { href: "/statistika", name: "Statistika", Icon: ChartNoAxesCombined }],
    admin: [{ href: "/admin", name: "Administracija", Icon: Settings2 },
      { href: "/organizacija", name: "Organizacija", Icon: Settings2 },
      { href: "/statistika", name: "Statistika", Icon: ChartNoAxesCombined }],
  }[data.role] : [];
  return <nav className="flex flex-wrap items-center justify-end gap-1.5" aria-label="Glavna navigacija">
    {data && [...links, { href: "/kalendar", name: "Kalendar", Icon: CalendarDays }].map(({ href, name, Icon }) =>
      <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
        className="inline-flex min-h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-1.5 text-sm whitespace-nowrap text-muted hover:bg-secondary hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-foreground sm:px-2.5"
        aria-label={name} title={name}><Icon size={17} /><span className="hidden sm:inline">{name}</span></Link>)}
    <button type="button" className={`${iconButton} ml-0.5 border border-border`} aria-label="Promeni temu" title="Promeni temu"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun size={17} className="dark:hidden" /><Moon size={17} className="hidden dark:block" />
    </button>
    {data ? <button type="button" className={iconButton} aria-label="Odjava" title="Odjava" onClick={async () => {
      try {
        await request("/api/auth/logout", "POST");
        window.location.assign("/");
      } catch { window.alert("Odjava nije uspela. Pokušaj ponovo."); }
    }}><LogOut size={17} /></button> :
      <Link className={primaryButton} href="/prijava">Prijava</Link>}
  </nav>;
}
