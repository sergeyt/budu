import { requireUser } from "@/lib/api-auth";
import { listOwnPlans } from "@/lib/bookings";
import { errorMiddleware } from "@/lib/error";

/** The player's bookings and events ahead. */
export const GET = errorMiddleware(async () => {
  const { userId } = await requireUser();
  return await listOwnPlans(userId);
});
