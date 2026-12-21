import { fail, type User } from "./http";
import { requireSubject } from "./permissions";
import type { Transaction } from "./prisma";

export async function moderatedClass(tx: Transaction, user: User, id: number) {
  const session = await tx.classSession.findUnique({ where: { id } });
  if (!session) return fail(404, "Čas nije pronađen.");
  await requireSubject(tx, user, session.subject_id, session.academic_year);
  return session;
}

export function requireActiveClass(
  session: { cancelled: number; start_at: bigint; end_at: bigint },
  now = BigInt(Date.now()),
) {
  if (session.cancelled) return fail(409, "Čas je otkazan.");
  if (now < session.start_at || now >= session.end_at)
    return fail(409, "Evidentiranje je moguće samo dok čas traje.");
}
