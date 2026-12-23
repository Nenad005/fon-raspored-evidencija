import { weekFrom } from "./dates.ts";

export type HeatmapClass = {
  id: number;
  kind: string;
  date: string;
  start_at: number;
  end_at: number;
  room: string;
  group: string | null;
  status: string | null;
  elsewhere: boolean;
};

export type HeatmapData = {
  weeks: string[];
  classes: (HeatmapClass & { student_id: number })[];
  serverNow: number;
};

export function attendanceWeeks(from: string, to: string) {
  const weeks: string[] = [];
  const last = weekFrom(to)[0];
  for (
    let date = weekFrom(from)[0];
    date <= last;
    date = new Date(Date.parse(date) + 7 * 86_400_000)
      .toISOString()
      .slice(0, 10)
  ) {
    weeks.push(date);
  }
  return weeks;
}

export function heatmapStatus(item: HeatmapClass, now: number) {
  if (item.status === "present") return "present";
  if (item.end_at <= now) return "absent";
  return item.start_at <= now ? "active" : "future";
}
