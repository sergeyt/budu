import { notFound } from "next/navigation";
import PlaceBookingPage from "@/components/booking/PlaceBookingPage";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { signInHref } from "@/lib/signInReturn";

export const dynamic = "force-dynamic";

/** Free tables by day. Open to everyone; booking needs a sign-in. */
export default async function BookingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [session, place] = await Promise.all([
    auth(),
    prisma.place.findUnique({
      where: { id, archived_at: null },
      select: { id: true, name: true, timezone: true, booking_enabled: true },
    }),
  ]);
  if (!place) {
    notFound();
  }
  return (
    <PlaceBookingPage
      place={place}
      tab="booking"
      signedIn={!!session?.user?.id}
      signInHref={signInHref(place.id)}
    />
  );
}
