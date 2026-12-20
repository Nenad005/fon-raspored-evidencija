import { fail } from "./http";
import type { Transaction } from "./prisma";
import { readSnapshot } from "./snapshot";

type Kind = "P" | "V";
const catalog = new Map<string, Map<string, Set<Kind>>>();
for (const subjects of Object.values(readSnapshot().timetable)) {
  for (const [name, types] of Object.entries(subjects)) {
    const groups = catalog.get(name) ?? new Map<string, Set<Kind>>();
    for (const kind of ["P", "V"] as const) for (const slot of types[kind] ?? []) {
      for (const code of slot.grupe) {
        const kinds = groups.get(code) ?? new Set<Kind>();
        kinds.add(kind);
        groups.set(code, kinds);
      }
    }
    catalog.set(name, groups);
  }
}

export async function subjectGroups(tx: Transaction, subjectId: number, year: string) {
  const subject = await tx.subject.findUnique({ where: { id: subjectId }, select: { name: true } });
  if (!subject) return fail(404, "Predmet nije pronađen.");
  // The source catalogue is independent of editable terms and exists before a new year is scheduled.
  const groups = new Map([...catalog.get(subject.name) ?? []].map(([code, kinds]) => [code, new Set(kinds)]));
  const add = (code: string, kind: string) => {
    if (kind !== "P" && kind !== "V") return;
    const kinds = groups.get(code) ?? new Set<Kind>();
    kinds.add(kind);
    groups.set(code, kinds);
  };
  const overrides = await tx.enrollmentGroup.findMany({
    where: { subject_id: subjectId, academic_year: year }, select: { group_code: true, kind: true },
  });
  for (const group of overrides) add(group.group_code, group.kind);
  if (!catalog.has(subject.name)) {
    const imported = await tx.classGroup.findMany({
      where: { session: { subject_id: subjectId, academic_year: year, source_key: { not: null } } },
      select: { group_code: true, session: { select: { kind: true } } },
    });
    for (const group of imported) add(group.group_code, group.session.kind);
  }
  const rows = await tx.studyGroup.findMany({ where: { code: { in: [...groups.keys()] } } });
  return rows.map((group) => ({ ...group, kinds: (["P", "V"] as const).filter((kind) => groups.get(group.code)?.has(kind)) }))
    .sort((a, b) => a.year - b.year || a.code.localeCompare(b.code, "sr", { numeric: true }));
}

export async function requireSubjectGroups(tx: Transaction, subjectId: number, year: string, kind: Kind, selected: string[]) {
  const allowed = new Set((await subjectGroups(tx, subjectId, year)).filter((group) => group.kinds.includes(kind)).map((group) => group.code));
  const invalid = selected.filter((code) => !allowed.has(code));
  if (invalid.length) return fail(400, `Grupe ${invalid.join(", ")} nisu dodeljene ovom predmetu za ${kind === "P" ? "predavanja" : "vežbe"} u izabranoj godini.`);
}
