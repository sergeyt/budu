import { NextResponse } from "next/server";
import { requirePlaceManager } from "@/lib/api-auth";
import { addResources, getBookingSettings } from "@/lib/bookingAdmin";
import { errorMiddleware, errors } from "@/lib/error";
import { AddResources } from "@/lib/validation";

type Params = { id?: string };

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceManager(placeId);
  // Also reports a place that does not exist.
  await getBookingSettings(placeId);
  const parsed = AddResources.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("resources", parsed.error.flatten());
  }
  return NextResponse.json(await addResources(placeId, parsed.data.names), {
    status: 201,
  });
});
