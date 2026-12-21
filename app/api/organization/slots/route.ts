import { z } from "zod";
import { api, body, requireUser } from "../../../../lib/http";
import { organizationContext } from "../../../../lib/permissions";
import { deleteSlot, saveSlot, slotFields } from "../../../../lib/weekly-slots";

export const POST = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  return saveSlot(user, await body(request, slotFields));
});
export const DELETE = api(async (request) => {
  const user = await requireUser(request, "admin", "moderator");
  return deleteSlot(
    user,
    await body(
      request,
      organizationContext.extend({ id: z.number().int().positive() }),
    ),
  );
});
