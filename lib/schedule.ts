import { validDate } from "./dates.ts";

export type ClassRow = {
  id: number;
  subject: string;
  subject_id: number;
  kind: "P" | "V";
  date: string;
  start_at: number;
  end_at: number;
  room: string;
  cancelled: number;
  groups: string;
  status?: string;
  guest?: boolean;
};

export function dateRange(from: string, to: string) {
  return (
    validDate(from) &&
    validDate(to) &&
    from <= to &&
    Date.parse(to) - Date.parse(from) <= 366 * 86_400_000
  );
}
