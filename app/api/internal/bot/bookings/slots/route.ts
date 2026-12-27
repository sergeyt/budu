import { z } from "zod";
import { getDaySlots } from "@/lib/bookings";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

const Query = z.object({
  date: z.iso.date(),
  place_id: z.string().min(1).optional(),
  resource_id: z.string().min(1).optional(),
});

/**
 * Slots of a day at `place_id`, or at the place of `resource_id`: a Telegram
 * button is too short to carry both ids.
 */
export const GET = botRoute(async (req) => {
  const parsed = Query.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!parsed.success) {
    throw errors.invalidPayload("slots", parsed.error.flatten());
  }
  const { date, place_id: placeId, resource_id: resourceId } = parsed.data;
  const place = await prisma.place.findFirst({
    where: resourceId
      ? { resources: { some: { id: resourceId } } }
      : { id: placeId ?? "" },
    select: { id: true, name: true },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  return {
    place_id: place.id,
    place_name: place.name,
    ...(await getDaySlots(place.id, date)),
  };
});
