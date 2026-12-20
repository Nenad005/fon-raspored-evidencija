import { fail } from "./http";
import { canModerate } from "./class-queries";
import type { Transaction } from "./prisma";

export async function moderatedClass(tx: Transaction, userId: number, id: number) {
  const session = await tx.classSession.findUnique({ where: { id } });
  if (!session) return fail(404, "Čas nije pronađen.");
  if (!await canModerate(tx, userId, session.subject_id, session.academic_year)) return fail(403, "Predmet ti nije dodeljen za ovu školsku godinu.");
  return session;
}

export function requireActiveClass(session: { cancelled: number; start_at: bigint; end_at: bigint }, now = BigInt(Date.now())) {
  if (session.cancelled) return fail(409, "Čas je otkazan.");
  if (now < session.start_at || now >= session.end_at) return fail(409, "Evidentiranje je moguće samo dok čas traje.");
}
