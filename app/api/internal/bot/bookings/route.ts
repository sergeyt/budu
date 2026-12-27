import { z } from "zod";
import { bookSlot, listOwnPlans } from "@/lib/bookings";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { CreateBooking } from "@/lib/validation";

const Body = CreateBooking.extend({ user_id: z.string().min(1) });

/** The player's bookings and events ahead. */
export const GET = botRoute(async (req) => {
  const userId = new URL(req.url).searchParams.get("user_id");
  if (!userId) {
    throw errors.missingParam("user_id");
  }
  return await listOwnPlans(userId);
});

/** Book a slot. Repeating it returns the same booking. */
export const POST = botRoute(async (req) => {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking", parsed.error.flatten());
  }
  const { user_id: userId, ...input } = parsed.data;
  return await bookSlot(userId, input);
});
