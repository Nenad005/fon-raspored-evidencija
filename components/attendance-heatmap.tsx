"use client";

import { useState } from "react";
import Link from "next/link";
import { localTime, weekFrom } from "../lib/dates";
import { heatmapStatus, type HeatmapClass } from "../lib/attendance-heatmap";

const statuses = {
  present: { label: "Prisutan", mark: "✓", color: "bg-success text-success-foreground" },
  absent: { label: "Odsutan", mark: "×", color: "bg-danger text-danger-foreground" },
  active: { label: "U toku", mark: "•", color: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100" },
  future: { label: "Predstoji", mark: "○", color: "bg-secondary text-muted" },
};

const shortDate = (date: string) =>
  `${date.slice(8, 10)}.${date.slice(5, 7)}.`;
const term = (item: HeatmapClass) =>
  `${shortDate(item.date)} ${localTime(new Date(item.start_at))}–${localTime(new Date(item.end_at))}`;

export function HeatmapLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
      {Object.values(statuses).map((status) => (
        <span key={status.label} className="flex items-center gap-1.5">
          <span className={`inline-flex size-5 items-center justify-center rounded ${status.color}`}>
            {status.mark}
          </span>
          {status.label}
        </span>
      ))}
      <span>— Bez termina</span>
    </div>
  );
}

export function AttendanceHeatmap({
  weeks,
  classes,
  now,
}: {
  weeks: string[];
  classes: HeatmapClass[];
  now: number;
}) {
  const [selected, setSelected] = useState<HeatmapClass | null>(null);
  const cells = new Map<string, HeatmapClass[]>();
  for (const item of classes) {
    const key = `${item.kind}:${weekFrom(item.date)[0]}`;
    cells.set(key, [...(cells.get(key) ?? []), item]);
  }
  return (
    <div className="inline-grid gap-1.5">
      <table className="w-auto border-separate border-spacing-1 text-center text-xs">
        <caption className="sr-only">Prisustvo po nedeljama: predavanja i vežbe</caption>
        <thead>
          <tr>
            <th scope="col" className="border-0 p-0" />
            {weeks.map((week, index) => (
              <th
                scope="col"
                key={week}
                title={`Nedelja od ${week}`}
                className="border-0 p-0 text-center text-[10px] font-normal"
              >
                {index + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(["P", "V"] as const).map((kind) => (
            <tr key={kind}>
              <th scope="row" title={kind === "P" ? "Predavanja" : "Vežbe"} className="border-0 py-0 pr-1 pl-0 text-xs">
                {kind}
              </th>
              {weeks.map((week) => (
                <td key={week} className="border-0 p-0">
                  <div className="flex flex-col items-center gap-1">
                    {(cells.get(`${kind}:${week}`) ?? []).map((item) => {
                      const status = statuses[heatmapStatus(item, now)];
                      const label = `${kind} · ${term(item)} · ${status.label}${item.elsewhere ? " (u drugom terminu)" : ""} · ${item.room} · grupa ${item.group ?? "—"}`;
                      return (
                        <button
                          type="button"
                          key={item.id}
                          title={label}
                          aria-label={label}
                          aria-pressed={selected?.id === item.id}
                          onClick={() => setSelected(selected?.id === item.id ? null : item)}
                          className={`flex size-6 cursor-pointer items-center justify-center rounded font-semibold ${status.color} ${selected?.id === item.id ? "ring-2 ring-focus" : ""}`}
                        >
                          {status.mark}
                        </button>
                      );
                    })}
                    {!cells.has(`${kind}:${week}`) && (
                      <span className="flex size-6 items-center justify-center text-muted">—</span>
                    )}
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {selected && (
        <div className="max-w-md text-xs text-muted" role="status">
          {selected.kind} · {term(selected)} · {statuses[heatmapStatus(selected, now)].label}
          {selected.elsewhere && " (u drugom terminu)"}
          {" · "}{selected.room} · {selected.group ?? "—"}{" · "}
          <Link className="underline" href={`/moderacija/${selected.id}`}>Evidencija</Link>
        </div>
      )}
    </div>
  );
}
