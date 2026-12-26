import { errorMiddleware, errors } from "@/lib/error";
import { requireTelegramInitData } from "@/lib/tg-api-auth";
import { loadTgEvent } from "@/lib/tgEvent";

type Params = { id?: string };

/** Mini App: event details, participants, and the viewer's own status. */
export const GET = errorMiddleware<Params>(async (req, ctx) => {
  const { user } = requireTelegramInitData(req);
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  return await loadTgEvent(id, user?.id);
});
