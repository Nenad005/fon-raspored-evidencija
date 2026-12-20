import Link from "next/link";
import Image from "next/image";
import type { Metadata } from "next";
import { ThemeProvider } from "next-themes";
import { Navigation } from "../components/navigation";
import "./style.css";

export const metadata: Metadata = {
  title: "FON Evidencija",
  description: "Raspored nastave i evidencija prisustva",
  icons: { apple: "/fon-mark.png" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="sr-Latn" suppressHydrationWarning>
    <body>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <header className="site-header"><div className="frame header">
          <Link className="brand" href="/" aria-label="FON Evidencija – početna">
            <Image src="/fon-logo.webp" alt="FON" width={76} height={48} priority />
          </Link>
          <Navigation />
        </div></header>
        <main className="frame">{children}</main>
        <footer className="site-footer">FON Evidencija · Raspored nastave</footer>
      </ThemeProvider>
    </body>
  </html>;
}
