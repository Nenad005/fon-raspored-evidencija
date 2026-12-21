import { teachingCalendar } from "../../lib/teaching-periods";
import { weekFrom } from "../../lib/dates";
import { Statistics } from "./statistics";

export default async function Page() {
  const { current, today } = await teachingCalendar();
  const [from, to] = current
    ? [current.date_from, current.date_to]
    : weekFrom(today);
  return <Statistics from={from} to={to} />;
}
