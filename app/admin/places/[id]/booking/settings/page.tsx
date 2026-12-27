import { notFound } from "next/navigation";
import AdminBookingHeader from "@/components/booking/AdminBookingHeader";
import BookingSettingsForm from "@/components/booking/BookingSettingsForm";
import { getBookingSettings } from "@/lib/bookingAdmin";
import { prisma } from "@/lib/prisma";
import { requirePlaceManagerPage } from "../access";

export const dynamic = "force-dynamic";

/** A place's tables, booking hours and limits. */
export default async function BookingSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>;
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

  return (
    <AdminBookingHeader
      placeId={placeId}
      placeName={place.name}
      timezone={settings.timezone}
      screen="settings"
    >
      <BookingSettingsForm placeId={placeId} settings={settings} />
    </AdminBookingHeader>
  );
}
