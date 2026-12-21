import Link from "next/link";
import { CalendarDays } from "lucide-react";
import {
  iconTile,
  primaryButton,
  secondaryButton,
} from "../components/ui-styles";
import { teachingCalendar } from "../lib/teaching-periods";

export default async function Home() {
  const { current } = await teachingCalendar();
  return (
    <div className="mx-auto grid max-w-[590px] gap-6 pt-2 text-center sm:pt-3">
      <div>
        <h1 className="uppercase">Raspored nastave</h1>
        {current && (
          <p className="mt-2 mb-0 text-lg font-light text-muted">
            <strong className="font-bold tracking-wide text-accent uppercase">
              {current.semester}
            </strong>{" "}
            semestar {current.academic_year}
          </p>
        )}
      </div>
      <section className="mx-auto mt-3.5 grid max-w-[360px] justify-items-center gap-4 py-5">
        <span className={iconTile}>
          <CalendarDays size={22} strokeWidth={1.6} />
        </span>
        <div>
          <h2 className="mb-1.5">Tvoj raspored i prisustvo</h2>
          <p className="mb-0 text-sm text-muted">
            Prijavi se da vidiš časove svoje grupe, evidentiraš prisustvo QR
            kodom moderatora i proveriš evidenciju po predmetima.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Link className={primaryButton} href="/prijava">
            Prijava
          </Link>
          <Link className={secondaryButton} href="/aktivacija">
            Prvi pristup
          </Link>
        </div>
      </section>
    </div>
  );
}
