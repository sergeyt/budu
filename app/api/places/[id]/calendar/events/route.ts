import { getBookingSettings } from "@/lib/bookingAdmin";
import { calendarDayBoundaries, FULL_CALENDAR_DAY } from "@/lib/bookingWeek";
import { listBookableDaysInRange, listBusyTimes } from "@/lib/bookings";
import { errorMiddleware, errors } from "@/lib/error";
import { getPlaceForCalendar, listPlaceEventsInRange } from "@/lib/calendar";

type Params = { id?: string };

function parseRange(url: URL): { from: Date; to: Date } {
  const fromRaw = url.searchParams.get("from");
  const toRaw = url.searchParams.get("to");
  if (!fromRaw || !toRaw) {
    throw errors.missingParam("from/to");
  }
  const from = new Date(fromRaw);
  const to = new Date(toRaw);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw errors.invalidPayload("range", { from: fromRaw, to: toRaw });
  }
  return { from, to };
}

/** Public read — no auth. Scheduled events, and when no table is free. */
export const GET = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const place = await getPlaceForCalendar(placeId);
  const { from, to } = parseRange(new URL(req.url));
  const bookingSettings = place.booking_enabled
    ? await getBookingSettings(placeId)
    : null;
  const [events, busy, bookable_days] = await Promise.all([
    listPlaceEventsInRange({ placeId, from, to, includeCancelled: false }),
    listBusyTimes(place, from, to),
    bookingSettings
      ? listBookableDaysInRange(placeId, from, to)
      : Promise.resolve([]),
  ]);
  const day_boundaries = place.booking_enabled
    ? calendarDayBoundaries(bookingSettings?.booking_hours ?? [])
    : FULL_CALENDAR_DAY;
  return {
    place: {
      id: place.id,
      name: place.name,
      timezone: place.timezone,
      booking_enabled: place.booking_enabled,
    },
    events,
    busy,
    bookable_days,
    day_boundaries,
  };
});
