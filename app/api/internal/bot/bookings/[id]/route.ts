import { z } from "zod";
import { cancelOwnBooking } from "@/lib/bookings";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { id?: string };

const Body = z.object({ user_id: z.string().min(1) });

/** A player cancels their own booking. */
export const DELETE = botRoute<Params>(async (req, ctx) => {
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking", parsed.error.flatten());
  }
  await cancelOwnBooking(parsed.data.user_id, id);
  return { ok: true };
});
