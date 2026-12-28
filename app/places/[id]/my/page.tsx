import { notFound, redirect } from "next/navigation";
import PlaceBookingPage from "@/components/booking/PlaceBookingPage";
import { adminPlaceCalendarHref } from "@/lib/api-auth";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signInHref } from "@/lib/signInReturn";

export const dynamic = "force-dynamic";

/** The player's own bookings and events, at every place. */
export default async function MyPlansPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [session, place] = await Promise.all([
    auth(),
    prisma.place.findUnique({
      where: { id },
      select: { id: true, name: true, timezone: true, booking_enabled: true },
    }),
  ]);
  if (!place) {
    notFound();
  }
  if (!session?.user?.id) {
    redirect(signInHref(place.id));
  }
  const adminHref = await adminPlaceCalendarHref(session.user.id, place.id);
  return (
    <PlaceBookingPage
      place={place}
      tab="my"
      signedIn
      signInHref={signInHref(place.id)}
      adminHref={adminHref}
    />
  );
}
