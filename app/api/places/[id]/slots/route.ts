import { z } from "zod";
import { getDaySlots } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";

type Params = { id?: string };

/** Public read, like the calendar: shows free or taken, never who booked. */
export const GET = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const date = z.iso
    .date()
    .safeParse(new URL(req.url).searchParams.get("date"));
  if (!date.success) {
    throw errors.invalidPayload("date");
  }
  return await getDaySlots(placeId, date.data);
});
