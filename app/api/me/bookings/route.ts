import { requireUser } from "@/lib/api-auth";
import { listOwnBookings } from "@/lib/bookings";
import { errorMiddleware } from "@/lib/error";

export const GET = errorMiddleware(async () => {
  const { userId } = await requireUser();
  return await listOwnBookings(userId);
});
