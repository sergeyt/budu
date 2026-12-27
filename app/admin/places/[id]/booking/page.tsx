import { DateTime } from "luxon";
import { notFound } from "next/navigation";
import AdminBookingHeader from "@/components/booking/AdminBookingHeader";
import BookingDay from "@/components/booking/BookingDay";
import { getBookingSettings } from "@/lib/bookingAdmin";
import { listPlaceBookings } from "@/lib/bookings";
import { slotsForDay } from "@/lib/bookingSlots";
import { prisma } from "@/lib/prisma";
import { localTimeToDate } from "@/lib/templates";
import { requirePlaceManagerPage } from "./access";

export const dynamic = "force-dynamic";

/** One day of a place's bookings, with names. `?date=YYYY-MM-DD`. */
export default async function BookingDayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const { id: placeId } = await params;
  await requirePlaceManagerPage(placeId);
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    select: { name: true },
  });
  if (!place) {
    notFound();
  }

  const settings = await getBookingSettings(placeId);
  const { timezone } = settings;
  const now = DateTime.now().setZone(timezone);
  const { date: asked } = await searchParams;
  const parsed = DateTime.fromISO(String(asked), { zone: timezone });
  const day = (parsed.isValid ? parsed : now).startOf("day");
  const date = day.toFormat("yyyy-MM-dd");

  const slots = slotsForDay(
    settings.booking_hours.map((h) => ({
      ...h,
      opens_at: localTimeToDate(h.opens_at),
      closes_at: localTimeToDate(h.closes_at),
    })),
    timezone,
    date,
  );
  // A place open past midnight still shows its whole evening.
  const midnight = day.plus({ days: 1 }).toMillis();
  const lastEnd = slots.at(-1)?.end.getTime() ?? midnight;
  const { bookings, events } = await listPlaceBookings(
    placeId,
    day.toJSDate(),
    new Date(Math.max(lastEnd, midnight)),
  );

  return (
    <AdminBookingHeader
      placeId={placeId}
      placeName={place.name}
      timezone={timezone}
      screen="day"
    >
      <BookingDay
        placeId={placeId}
        timezone={timezone}
        date={date}
        today={now.toFormat("yyyy-MM-dd")}
        resources={settings.resources}
        bookings={bookings}
        events={events}
        slots={slots
          .filter((slot) => slot.end > now.toJSDate())
          .map((slot) => ({
            start_at: slot.start.toISOString(),
            end_at: slot.end.toISOString(),
          }))}
      />
    </AdminBookingHeader>
  );
}
