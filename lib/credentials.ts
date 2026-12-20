import { randomBytes } from "node:crypto";
import { hashSync } from "bcryptjs";

export function newActivation() {
  const code = randomBytes(18).toString("base64url");
  return { code, hash: hashSync(code, 12) };
}
