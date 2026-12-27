import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DateTime } from "luxon";
import AdminCalendarClient from "@/components/calendar/AdminCalendarClient";
import { getBookingSettings } from "@/lib/bookingAdmin";
import { prisma } from "@/lib/prisma";
import { Loading } from "@/ui/index";
import { requirePlaceManagerPage } from "../booking/access";

export const dynamic = "force-dynamic";

/** A place's events and bookings. `?date=YYYY-MM-DD` opens that day. */
export default async function AdminPlaceCalendarPage({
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
  const settings = await getBookingSettings(placeId);
  const { date: asked } = await searchParams;
  const day = DateTime.fromISO(String(asked));

  return (
    <Suspense fallback={<Loading minH="50dvh" />}>
      <AdminCalendarClient
        placeId={placeId}
        placeName={place.name}
        settings={settings}
        today={DateTime.now().setZone(settings.timezone).toFormat("yyyy-MM-dd")}
        date={day.isValid ? day.toFormat("yyyy-MM-dd") : undefined}
      />
    </Suspense>
  );
}
