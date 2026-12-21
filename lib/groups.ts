type Range = { grupa: string; od: string; do: string };
export type GroupRanges = Record<string, Record<string, Range[]>>;

const collator = new Intl.Collator("sr-Cyrl");
const letters = Array.from("абвгдђежзијклљмнњопрстћуфхцчџш");
const alphabet: Record<string, string> = Object.fromEntries(
  [..."abvgdđežzijklmnoprstćufhcčš"].map((letter, index) => [
    letter,
    [..."абвгдђежзијклмнопрстћуфхцчш"][index],
  ]),
);

export function surnameKey(value: string) {
  return value
    .normalize("NFC")
    .toLocaleLowerCase("sr")
    .trim()
    .replace(
      /dž|lj|nj|dj|[a-zčćđšž]/g,
      (letter) =>
        (({ dž: "џ", lj: "љ", nj: "њ", dj: "ђ" }) as Record<string, string>)[
          letter
        ] ??
        alphabet[letter] ??
        letter,
    );
}

export function matchingGroups(
  ranges: GroupRanges,
  year: number,
  program: string,
  module: string,
  surname: string,
) {
  const byYear = ranges[`year${year}`] ?? {};
  const candidates = byYear[module] ?? byYear[program] ?? [];
  const name = surnameKey(surname);
  return candidates
    .filter(({ od, do: end }) => {
      const lower = surnameKey(od.replace(/-$/, ""));
      const upper = surnameKey(end.replace(/-$/, ""));
      const sameInitial = letters.includes(upper) && name.startsWith(upper);
      return (
        collator.compare(name, lower) >= 0 &&
        (sameInitial || collator.compare(name, upper) <= 0)
      );
    })
    .map((range) => range.grupa);
}
