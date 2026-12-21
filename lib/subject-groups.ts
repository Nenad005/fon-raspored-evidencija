import { fail } from "./http";
import type { Transaction } from "./prisma";
import { readSnapshot } from "./snapshot";

type Kind = "P" | "V";
type Listing = { group_code: string; kind: string };
const catalog = new Map<string, Listing[]>();
for (const subjects of Object.values(readSnapshot().timetable)) {
  for (const [name, types] of Object.entries(subjects)) {
    const groups = catalog.get(name) ?? [];
    for (const kind of ["P", "V"] as const)
      for (const slot of types[kind] ?? []) {
        for (const group_code of slot.grupe) groups.push({ group_code, kind });
      }
    catalog.set(name, groups);
  }
}

export async function subjectGroups(
  tx: Transaction,
  subjectId: number,
  year: string,
) {
  const subject = await tx.subject.findUnique({
    where: { id: subjectId },
    select: { name: true },
  });
  if (!subject) return fail(404, "Predmet nije pronađen.");
  // Only imported classes can stand in for a missing catalogue entry.
  const listed =
    catalog.get(subject.name) ??
    (await tx.$queryRaw<Listing[]>`
    SELECT DISTINCT g.group_code, c.kind FROM class_groups g JOIN classes c ON c.id = g.class_id
    WHERE c.subject_id = ${subjectId} AND c.academic_year = ${year} AND c.source_key IS NOT NULL`);
  const assigned = await tx.enrollmentGroup.findMany({
    where: { subject_id: subjectId, academic_year: year },
    select: { group_code: true, kind: true },
    distinct: ["group_code", "kind"],
  });
  const groups = new Map<string, Set<string>>();
  for (const { group_code, kind } of [...listed, ...assigned]) {
    groups.set(
      group_code,
      (groups.get(group_code) ?? new Set<string>()).add(kind),
    );
  }
  const rows = await tx.studyGroup.findMany({
    where: { code: { in: [...groups.keys()] } },
  });
  return rows
    .map((group) => ({
      ...group,
      kinds: (["P", "V"] as const).filter((kind) =>
        groups.get(group.code)?.has(kind),
      ),
    }))
    .sort(
      (a, b) =>
        a.year - b.year ||
        a.code.localeCompare(b.code, "sr", { numeric: true }),
    );
}

export async function requireSubjectGroups(
  tx: Transaction,
  subjectId: number,
  year: string,
  kind: Kind,
  selected: string[],
) {
  const allowed = new Set(
    (await subjectGroups(tx, subjectId, year))
      .filter((group) => group.kinds.includes(kind))
      .map((group) => group.code),
  );
  const invalid = selected.filter((code) => !allowed.has(code));
  if (invalid.length)
    return fail(
      400,
      `Grupe ${invalid.join(", ")} nisu dodeljene ovom predmetu za ${kind === "P" ? "predavanja" : "vežbe"} u izabranoj godini.`,
    );
}
