export const zone = "Europe/Belgrade";
export type TeachingPeriod = {
  academic_year: string;
  semester: string;
  date_from: string;
  date_to: string;
};

export function periodForDate(periods: TeachingPeriod[], date: string) {
  return periods.find((period) => period.date_to >= date) ?? periods.at(-1);
}

export function localDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map((key) => parts.find((part) => part.type === key)!.value)
    .join("-");
}

export function localTime(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !isNaN(+date) &&
    date.toISOString().startsWith(value)
  );
}

export function instant(date: string, time: string) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const guess = new Date(wanted);
  const shown = Date.parse(`${localDate(guess)}T${localTime(guess)}:00Z`);
  return wanted - (shown - wanted);
}

export function dates(from: string, to: string) {
  const result: string[] = [];
  for (
    let time = Date.parse(from);
    time <= Date.parse(to);
    time += 86_400_000
  ) {
    result.push(new Date(time).toISOString().slice(0, 10));
  }
  return result;
}

export function academicYear(date: string) {
  const year = Number(date.slice(0, 4)) - (date.slice(5) < "09-28" ? 1 : 0);
  return `${year}/${String(year + 1).slice(2)}`;
}

export function weekFrom(date: string) {
  const start = new Date(`${date}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const from = start.toISOString().slice(0, 10);
  start.setUTCDate(start.getUTCDate() + 6);
  return [from, start.toISOString().slice(0, 10)] as const;
}
