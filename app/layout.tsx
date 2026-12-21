import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { Navigation } from "../components/navigation";
import { homePath } from "../lib/auth-return";
import { pageUser } from "../lib/http";
import "./globals.css";

export const metadata: Metadata = {
  title: "FON Evidencija",
  description: "Raspored nastave i evidencija prisustva",
  icons: { apple: "/fon-mark.png" },
};

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await pageUser();
  const home = user ? homePath(user.role) : "/prijava";
  return (
    <html lang="sr-Latn" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <header className="sticky top-0 z-10 border-b border-border bg-background/92 backdrop-blur-md">
            <div className="mx-auto flex min-h-[60px] max-w-3xl items-center justify-between gap-3 px-3.5 sm:min-h-[71px] sm:px-5">
              <Link
                className="shrink-0"
                href={home}
                aria-label="FON Evidencija – početna"
              >
                <Image
                  className="h-auto w-[63px] sm:w-[74px] dark:brightness-0 dark:invert"
                  src="/fon-logo.webp"
                  alt="FON"
                  width={76}
                  height={48}
                  priority
                />
              </Link>
              <Navigation
                role={user?.role}
                professor={Boolean(user?.professorYear)}
              />
            </div>
          </header>
          <main className="mx-auto w-full max-w-[1000px] flex-1 px-3.5 pt-6 pb-16 sm:px-5 sm:pt-[42px]">
            {children}
          </main>
          <footer className="border-t border-border p-5 text-center text-sm text-muted">
            FON Evidencija · Raspored nastave
          </footer>
        </ThemeProvider>
      </body>
    </html>
  );
}
