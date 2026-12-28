import { Suspense } from "react";
import { notFound } from "next/navigation";
import { adminPlaceCalendarHref } from "@/lib/api-auth";
import { auth } from "@/lib/auth";
import { placeTabHrefs } from "@/lib/placeTabs";
import { prisma } from "@/lib/prisma";
import { signInHref } from "@/lib/signInReturn";
import PublicCalendarClient from "@/components/calendar/PublicCalendarClient";
import { getBookingSettings } from "@/lib/bookingAdmin";
import { calendarDayBoundaries, FULL_CALENDAR_DAY } from "@/lib/bookingWeek";
import { Loading } from "@/ui/index";

export const dynamic = "force-dynamic";

type Params = { id: string };

export default async function PublicPlaceCalendarPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { id: placeId } = await params;
  const [session, place] = await Promise.all([
    auth(),
    prisma.place.findUnique({
      where: { id: placeId, archived_at: null },
      select: { id: true, name: true, timezone: true, booking_enabled: true },
    }),
  ]);
  if (!place) {
    notFound();
  }

  const userId = session?.user?.id;
  const adminHref = await adminPlaceCalendarHref(userId, place.id);
  const dayBoundaries = place.booking_enabled
    ? calendarDayBoundaries((await getBookingSettings(place.id)).booking_hours)
    : FULL_CALENDAR_DAY;

  return (
    <Suspense fallback={<Loading minH="50dvh" />}>
      <PublicCalendarClient
        placeId={place.id}
        initialPlace={place}
        tabs={placeTabHrefs(place, !!userId)}
        bookingEnabled={place.booking_enabled}
        signedIn={!!userId}
        signInHref={signInHref(place.id)}
        adminHref={adminHref}
        dayBoundaries={dayBoundaries}
      />
    </Suspense>
  );
}
