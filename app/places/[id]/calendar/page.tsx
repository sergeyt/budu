import { Suspense } from "react";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { placeTabHrefs } from "@/lib/placeTabs";
import { prisma } from "@/lib/prisma";
import PublicCalendarClient from "@/components/calendar/PublicCalendarClient";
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

  return (
    <Suspense fallback={<Loading minH="50dvh" />}>
      <PublicCalendarClient
        placeId={place.id}
        initialPlace={place}
        tabs={placeTabHrefs(place, !!session?.user?.id)}
      />
    </Suspense>
  );
}
