import { surnameKey } from "./groups.ts";

export type ListeningRange = { group_code: string; lower_prefix: string; upper_prefix: string | null };
const collator = new Intl.Collator("sr-Cyrl");
export const surnameInitial = (surname: string) => surnameKey(surname).match(/\p{L}/u)?.[0] ?? "#";

// Keep whole initial-letter buckets together. Persisted ranges, not array order, determine membership.
export function balancedListeningRanges(surnames: string[], studyYear: number, program: "ISiT" | "MiO"): ListeningRange[] {
  if (!surnames.length) return [];
  const counts = new Map<string, number>();
  for (const surname of surnames) {
    const initial = surnameInitial(surname);
    counts.set(initial, (counts.get(initial) ?? 0) + 1);
  }
  const buckets = [...counts].sort(([a], [b]) => collator.compare(a, b));
  const count = Math.min(8, Math.ceil(surnames.length / 100), buckets.length);
  const starts = [0];
  let end = 0, cumulative = 0;
  for (let index = 1; index < count; index += 1) {
    const target = index * surnames.length / count;
    const maxEnd = buckets.length - (count - index);
    cumulative += buckets[end][1]; end += 1;
    while (end < maxEnd && Math.abs(cumulative + buckets[end][1] - target) <= Math.abs(cumulative - target)) {
      cumulative += buckets[end][1]; end += 1;
    }
    starts.push(end);
  }
  return starts.map((start, index) => ({
    group_code: `G${studyYear}${program === "ISiT" ? "I" : "M"}${index + 1}`,
    lower_prefix: index ? buckets[start][0] : "",
    upper_prefix: index + 1 < starts.length ? buckets[starts[index + 1]][0] : null,
  }));
}

export function listeningGroupFor(surname: string, ranges: ListeningRange[]) {
  const initial = surnameInitial(surname);
  return ranges.find((range) => collator.compare(initial, range.lower_prefix) >= 0 &&
    (range.upper_prefix === null || collator.compare(initial, range.upper_prefix) < 0))?.group_code;
}
