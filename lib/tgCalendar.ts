import { DateTime } from "luxon";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { listPlaceEventsInRange } from "@/lib/calendar";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

/**
 * The Mini App calendar: one place's events from today on, and the places to
 * switch between. Like the website, only admins see cancelled events.
 */
export async function loadTgCalendar(
  telegramUserId: number | undefined,
  placeId: string | null,
) {
  const places = await prisma.place.findMany({
    where: { archived_at: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, timezone: true, booking_enabled: true },
  });
  const place = placeId ? places.find((p) => p.id === placeId) : places[0];
  if (!place) {
    if (placeId) {
      throw errors.placeNotFound();
    }
    return { places, place: null, events: [] };
  }
  const today = DateTime.now().setZone(place.timezone).startOf("day");
  const events = await listPlaceEventsInRange({
    placeId: place.id,
    from: today.toJSDate(),
    to: today.plus({ years: 1 }).toJSDate(),
    includeCancelled:
      telegramUserId !== undefined &&
      (await isTelegramUserPlaceAdmin(telegramUserId, place.id)),
  });
  return { places, place, events };
}
