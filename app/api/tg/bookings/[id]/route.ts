import { cancelOwnBooking } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { requireTelegramUser } from "@/lib/tg-api-auth";

type Params = { id?: string };

/** Mini App: a player cancels their own booking. */
export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const userId = await requireTelegramUser(req);
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  await cancelOwnBooking(userId, id);
  return { ok: true };
});
