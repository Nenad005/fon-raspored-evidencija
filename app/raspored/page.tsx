import { teachingCalendar } from "../../lib/teaching-periods";
import { StudentSchedule } from "./schedule";

export default async function Page() {
  const { today, periods } = await teachingCalendar();
  return <StudentSchedule today={today} periods={periods} />;
}
