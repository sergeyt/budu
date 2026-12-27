import { requireUser } from "@/lib/api-auth";
import { bookSlot } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { CreateBooking } from "@/lib/validation";

export const POST = errorMiddleware(async (req) => {
  const { userId } = await requireUser();
  const parsed = CreateBooking.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking", parsed.error.flatten());
  }
  return await bookSlot(userId, parsed.data);
});
