"use client";

export type SubjectGroup = {
  code: string;
  year: number;
  program: string;
  module: string | null;
  kinds: ("P" | "V")[];
};

export function GroupPicker({
  groups,
  selected,
  onChange,
  disabled = false,
}: {
  groups: SubjectGroup[];
  selected: string[];
  onChange: (codes: string[]) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 rounded-lg border border-border p-3"
    >
      <legend className="px-1 text-sm font-semibold">
        Grupe koje slušaju ovaj termin
      </legend>
      <p className="mt-0 text-sm text-muted">
        Označi jednu ili više grupa. Prikazane su samo grupe ovog predmeta i
        tipa nastave.
      </p>
      {groups.length ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <label
              key={group.code}
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${selected.includes(group.code) ? "border-foreground bg-secondary" : "border-border hover:bg-secondary"}`}
            >
              <input
                type="checkbox"
                name="groups"
                value={group.code}
                checked={selected.includes(group.code)}
                className="mt-0.5 size-4 shrink-0 accent-current"
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selected, group.code]
                      : selected.filter((code) => code !== group.code),
                  )
                }
              />
              <span>
                <strong className="text-sm">{group.code}</strong>
                <span className="block text-xs text-muted">
                  {group.year}. godina · {group.program}
                  {group.module ? ` · ${group.module}` : ""}
                </span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p role="status" className="text-sm text-muted">
          Za ovaj predmet i tip nastave nema definisanih grupa. Nije moguće
          izabrati proizvoljnu fakultetsku grupu.
        </p>
      )}
      <p role="status" aria-live="polite" className="mb-0 text-sm">
        {selected.length
          ? `Izabrane grupe (${selected.length}): ${selected.join(", ")}`
          : "Nijedna grupa nije izabrana."}
      </p>
    </fieldset>
  );
}
