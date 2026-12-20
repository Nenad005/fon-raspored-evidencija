import Link from "next/link";
import { CalendarDays } from "lucide-react";

export default function Home() {
  return <div className="center-page">
    <div className="page-heading">
      <h1>Raspored nastave</h1>
      <p><strong className="semester">Zimski</strong> semestar 2026/27</p>
    </div>
    <section className="welcome">
      <span className="icon-tile"><CalendarDays size={22} strokeWidth={1.6} /></span>
      <div>
        <h2>Tvoj raspored i prisustvo</h2>
        <p>Prijavi se da vidiš časove svoje grupe, potvrdiš prisustvo i proveriš evidenciju po predmetima.</p>
      </div>
      <div className="row centered">
        <Link className="button" href="/prijava">Prijava</Link>
        <Link className="button secondary" href="/aktivacija">Prvi pristup</Link>
      </div>
    </section>
  </div>;
}
