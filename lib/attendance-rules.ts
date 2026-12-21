// Every P/V term is one two-teaching-hour block; different groups are never added to a student's denominator.
export function attendanceRequirement(
  planned: number,
  present: number,
  minimum: number | null,
) {
  const required = minimum === null ? 0 : Math.ceil((planned * minimum) / 100);
  return {
    planned,
    present,
    minimum,
    required,
    percentage: planned ? Math.round((present / planned) * 10_000) / 100 : null,
    meetsMinimum:
      minimum === null || minimum === 0
        ? true
        : planned
          ? present >= required
          : null,
  };
}
