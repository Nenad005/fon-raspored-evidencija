import type { Transaction } from "./prisma";

export async function classConflicts(
  tx: Transaction,
  times: { start: number; end: number }[],
  groups: string[],
  room: string,
  exclude: { classId?: number; slotId?: number },
) {
  const collisions = await tx.classSession.findMany({
    where: {
      cancelled: 0,
      ...(exclude.classId ? { id: { not: exclude.classId } } : {}),
      OR: times.map(({ start, end }) => ({
        start_at: { lt: BigInt(end) },
        end_at: { gt: BigInt(start) },
      })),
      ...(exclude.slotId
        ? {
            AND: {
              OR: [
                { weekly_slot_id: null },
                { weekly_slot_id: { not: exclude.slotId } },
              ],
            },
          }
        : {}),
    },
    select: {
      date: true,
      room: true,
      groups: { select: { group_code: true } },
    },
  });
  const warnings = new Set<string>();
  const normalizedRoom = room.trim().toLocaleLowerCase("sr");
  for (const other of collisions) {
    if (other.groups.some((group) => groups.includes(group.group_code)))
      warnings.add(`Preklapanje grupe: ${other.date}.`);
    if (other.room.trim().toLocaleLowerCase("sr") === normalizedRoom)
      warnings.add(`Preklapanje prostorije: ${other.date}.`);
  }
  return [...warnings];
}
