import { readFileSync } from "node:fs";
import type { GroupRanges } from "./groups.ts";

type Slot = {
  od: string;
  do: string;
  sala: string;
  grupe: string[];
  dan: string;
};
export type Snapshot = {
  timetable: Record<string, Record<string, Partial<Record<"P" | "V", Slot[]>>>>;
  groups: GroupRanges;
  departments: [string, string][];
  subjects: [
    string,
    string,
    number | null,
    number | null,
    number | null,
    number | null,
  ][];
  calendar: [string, string, boolean, string, string][];
};

let snapshot: Snapshot | undefined;
export function readSnapshot(): Snapshot {
  return (snapshot ??= JSON.parse(
    readFileSync("fixtures/fon.json", "utf8"),
  ) as Snapshot);
}
