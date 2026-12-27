import { requirePlaceManager } from "@/lib/api-auth";
import { cancelByStaff } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { CancelByStaff } from "@/lib/validation";

type Params = { id?: string };

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceManager(placeId);
  const parsed = CancelByStaff.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("cancel", parsed.error.flatten());
  }
  return { cancelled_ids: await cancelByStaff(req, placeId, parsed.data) };
});
