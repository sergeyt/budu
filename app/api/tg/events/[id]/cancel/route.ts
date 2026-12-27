import { requireManageableEvent } from "@/lib/bot/admin";
import { errorMiddleware, errors } from "@/lib/error";
import { cancelEvent } from "@/lib/eventAdmin";
import { requireTelegramInitData } from "@/lib/tg-api-auth";
import { loadTgEvent } from "@/lib/tgEvent";
import { CancelEvent } from "@/lib/validation";

type Params = { id?: string };

/** Mini App: an admin of the event's place cancels it. */
export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { user } = requireTelegramInitData(req);
  if (!user) {
    throw errors.unauthorized();
  }
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  await requireManageableEvent(user.id, id);
  const parsed = CancelEvent.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("cancel", parsed.error.flatten());
  }
  await cancelEvent(req, id, parsed.data.reason);
  return await loadTgEvent(id, user.id);
});
