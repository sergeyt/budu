import { Suspense } from "react";
import { redirect, notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isPlaceAdmin, isSuperAdmin } from "@/lib/api-auth";
import AdminCalendarClient from "@/components/calendar/AdminCalendarClient";
import { Loading } from "@/ui/index";

export const dynamic = "force-dynamic";

type Params = { id: string };

export default async function AdminPlaceCalendarPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    redirect("/");
  }

  const { id: placeId } = await params;
  const place = await prisma.place.findUnique({
    where: { id: placeId, archived_at: null },
  });
  if (!place) {
    notFound();
  }

  const allowed =
    (await isSuperAdmin(user.id)) || (await isPlaceAdmin(user.id, placeId));
  if (!allowed) {
    redirect("/admin");
  }

  return (
    <Suspense fallback={<Loading minH="50dvh" />}>
      <AdminCalendarClient
        placeId={place.id}
        placeName={place.name}
        timezone={place.timezone}
      />
    </Suspense>
  );
}
