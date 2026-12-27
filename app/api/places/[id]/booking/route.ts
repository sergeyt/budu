import { requirePlaceManager } from "@/lib/api-auth";
import { getBookingSettings, updateBookingSettings } from "@/lib/bookingAdmin";
import { errorMiddleware, errors } from "@/lib/error";
import { UpdateBookingSettings } from "@/lib/validation";

type Params = { id?: string };

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceManager(placeId);
  return await getBookingSettings(placeId);
});

export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceManager(placeId);
  // Also reports a place that does not exist.
  await getBookingSettings(placeId);
  const parsed = UpdateBookingSettings.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking settings", parsed.error.flatten());
  }
  return await updateBookingSettings(placeId, parsed.data);
});
