import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePlaceManager } from "@/lib/api-auth";
import { listPlaceBookings, reserveByStaff } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { ReserveByStaff } from "@/lib/validation";

type Params = { id?: string };

const time = z.iso.datetime({ offset: true }).transform((s) => new Date(s));
const Range = z.object({ from: time, to: time });

/** Bookings and blocks with names, for staff. */
export const GET = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceManager(placeId);
  const range = Range.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!range.success) {
    throw errors.invalidPayload("range", range.error.flatten());
  }
  return await listPlaceBookings(placeId, range.data.from, range.data.to);
});

/** Staff book for a person or block time for an event. */
export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const { userId } = await requirePlaceManager(placeId);
  const parsed = ReserveByStaff.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("booking", parsed.error.flatten());
  }
  return NextResponse.json(await reserveByStaff(placeId, userId, parsed.data), {
    status: 201,
  });
});
