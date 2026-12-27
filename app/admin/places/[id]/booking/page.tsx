import { notFound } from "next/navigation";
import AdminBookingHeader from "@/components/booking/AdminBookingHeader";
import BookingDay from "@/components/booking/BookingDay";
import { getBookingDay } from "@/lib/bookingAdmin";
import { prisma } from "@/lib/prisma";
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
    where: { id: placeId, archived_at: null },
    select: { name: true },
  });
  if (!place) {
    notFound();
  }

  const { date: asked } = await searchParams;
  const { settings, date, today, slots, bookings, events } =
    await getBookingDay(placeId, typeof asked === "string" ? asked : undefined);
  const { timezone } = settings;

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
        today={today}
        resources={settings.resources}
        bookings={bookings}
        events={events}
        slots={slots.map((slot) => ({
          start_at: slot.start.toISOString(),
          end_at: slot.end.toISOString(),
        }))}
      />
    </AdminBookingHeader>
  );
}
