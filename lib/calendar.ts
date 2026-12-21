import type { ClassRow } from "./schedule.ts";

const stamp = (time: number) =>
  new Date(time)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
const escape = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\n|\r/g, "\\n")
    .replace(/([,;])/g, "\\$1");
const title = (item: ClassRow) =>
  `${item.subject} — ${item.kind === "P" ? "Predavanje" : "Vežbe"}`;

function fold(line: string) {
  const encoder = new TextEncoder();
  let size = 0,
    result = "";
  for (const character of line) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > 75) {
      result += "\r\n ";
      size = 1;
    }
    result += character;
    size += bytes;
  }
  return result;
}

export function createCalendar(classes: ClassRow[], now = Date.now()) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FON Evidencija//SR",
  ];
  for (const item of classes.filter((row) => !row.cancelled)) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.id}@fon-evidencija.local`,
      `DTSTAMP:${stamp(now)}`,
      `DTSTART:${stamp(item.start_at)}`,
      `DTEND:${stamp(item.end_at)}`,
      `SUMMARY:${escape(title(item))}`,
      `LOCATION:${escape(item.room)}`,
      "END:VEVENT",
    );
  }
  return [...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}

export function googleCalendar(item: ClassRow) {
  return (
    "https://calendar.google.com/calendar/render?" +
    new URLSearchParams({
      action: "TEMPLATE",
      text: title(item),
      dates: `${stamp(item.start_at)}/${stamp(item.end_at)}`,
      location: item.room,
    })
  );
}
