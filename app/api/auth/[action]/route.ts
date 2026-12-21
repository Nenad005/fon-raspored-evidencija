import { compare, hash } from "bcryptjs";
import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { api, body, fail, sessionResponse } from "../../../../lib/http";

const loginFields = z.object({
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(72),
});
const activationFields = loginFields.extend({
  newPassword: z.string().min(10).max(72),
});

export const POST = api(
  async (request, { params }: { params: Promise<{ action: string }> }) => {
    const { action } = await params;
    if (action === "logout") {
      await prisma.authSession.deleteMany({
        where: { token: request.cookies.get("fon_session")?.value ?? "" },
      });
      return sessionResponse(request);
    }
    if (action !== "login" && action !== "register")
      return fail(404, "Nepoznata akcija.");
    const fields =
      action === "register"
        ? await body(request, activationFields)
        : await body(request, loginFields);
    const user = await prisma.user.findUnique({
      where: { username: fields.username },
      select: { id: true, credential: true, activated: true },
    });
    if (!user || !(await compare(fields.password, user.credential))) {
      return fail(401, "Podaci za pristup nisu ispravni.");
    }
    if (action === "register" && "newPassword" in fields) {
      if (user.activated) return fail(409, "Nalog je već aktiviran.");
      const password = z.string().min(10).parse(fields.newPassword);
      if (Buffer.byteLength(password) > 72)
        return fail(400, "Lozinka je preduga.");
      const result = await prisma.user.updateMany({
        where: { id: user.id, credential: user.credential, activated: 0 },
        data: { credential: await hash(password, 12), activated: 1 },
      });
      if (!result.count) return fail(409, "Aktivacioni kod više nije važeći.");
    } else if (!user.activated) {
      return fail(403, "Prvo aktiviraj nalog jednokratnim kodom.");
    }
    return sessionResponse(request, user.id);
  },
);
