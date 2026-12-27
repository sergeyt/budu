import { notFound, redirect } from "next/navigation";
import { PlaceForm } from "@/components/PlaceForm";
import { auth } from "@/lib/auth";
import { hasUpcoming } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/model";

export default async function EditPlacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (session?.user?.role !== UserRole.SUPERADMIN) {
    redirect("/admin");
  }
  const { id } = await params;
  const place = await prisma.place.findUnique({
    where: { id, archived_at: null },
    select: {
      id: true,
      name: true,
      timezone: true,
      location: true,
      description: true,
    },
  });
  if (!place) {
    notFound();
  }
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <PlaceForm
      place={place}
      timezones={
        zones.includes(place.timezone) ? zones : [place.timezone, ...zones]
      }
      timezoneLocked={await hasUpcoming(id)}
    />
  );
}
