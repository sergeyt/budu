import { requireUser } from "@/lib/api-auth";
import { cancelOwnBooking } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";

type Params = { id?: string };

/** A player cancels their own booking. */
export const DELETE = errorMiddleware<Params>(async (_req, ctx) => {
  const { userId } = await requireUser();
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  await cancelOwnBooking(userId, id);
  return { ok: true };
});
