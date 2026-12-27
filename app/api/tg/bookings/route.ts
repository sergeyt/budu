import { bookSlot, listOwnPlans } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { requireTelegramUser } from "@/lib/tg-api-auth";
import { CreateBooking } from "@/lib/validation";

/** Mini App: the player's bookings and events ahead. */
export const GET = errorMiddleware(async (req) => {
  return await listOwnPlans(await requireTelegramUser(req));
});

/** Mini App: book a slot. Repeating it returns the same booking. */
export const POST = errorMiddleware(async (req) => {
  const userId = await requireTelegramUser(req);
  const parsed = CreateBooking.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking", parsed.error.flatten());
  }
  return await bookSlot(userId, parsed.data);
});
