import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import {
  api,
  type IdContext,
  requireUser,
  routeId,
} from "../../../../../lib/http";
import {
  moderatedClass,
  requireActiveClass,
} from "../../../../../lib/attendance";
import { prisma } from "../../../../../lib/prisma";

export const POST = api(async (request, context: IdContext) => {
  const user = await requireUser(request, "moderator", "admin");
  const id = await routeId(context);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = await prisma.$transaction(async (tx) => {
    const session = await moderatedClass(tx, user, id);
    requireActiveClass(session);
    const values = { token, created_by: user.id, expires_at: session.end_at };
    await tx.attendanceQr.upsert({
      where: { class_id: id },
      create: { class_id: id, ...values },
      update: values,
    });
    return Number(session.end_at);
  });
  const origin =
    request.headers.get("origin") ||
    process.env.APP_PUBLIC_ORIGIN?.trim() ||
    request.nextUrl.origin;
  const url = new URL(`/prisustvo/${id}/${token}`, origin).href;
  const image = await QRCode.toDataURL(url, {
    width: 480,
    margin: 4,
    errorCorrectionLevel: "M",
  });
  return { url, image, expiresAt };
});
