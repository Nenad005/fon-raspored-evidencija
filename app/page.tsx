import Link from "next/link";

export default function Home() {
  return <div className="stack">
    <section className="card">
      <p className="muted">Fakultet organizacionih nauka</p>
      <h1>Raspored nastave i evidencija prisustva</h1>
      <p>Pronađi svoje časove, potvrdi prisustvo i pogledaj evidenciju po predmetima.</p>
      <div className="row">
        <Link className="button" href="/prijava">Prijava</Link>
        <Link className="button secondary" href="/aktivacija">Prvi pristup</Link>
      </div>
    </section>
  </div>;
}
