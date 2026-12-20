import Link from "next/link";
import type { Metadata } from "next";
import { Navigation } from "../components/navigation";
import "./style.css";

export const metadata: Metadata = {
  title: "FON Evidencija",
  description: "Raspored nastave i evidencija prisustva",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="sr-Latn">
    <body>
      <header><div className="frame header">
        <Link className="brand" href="/">FON Evidencija</Link>
        <Navigation />
      </div></header>
      <main className="frame">{children}</main>
    </body>
  </html>;
}
