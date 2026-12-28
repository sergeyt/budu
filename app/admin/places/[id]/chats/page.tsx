import { notFound } from "next/navigation";
import PlaceChats from "@/components/PlaceChats";
import { auth } from "@/lib/auth";
import { telegramChatUrl } from "@/lib/chatLinks";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/model";
import { requirePlaceManagerPage } from "../booking/access";

export const dynamic = "force-dynamic";

/** The Telegram chats that get a place's announcements. */
export default async function PlaceChatsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: placeId } = await params;
  await requirePlaceManagerPage(placeId);
  const place = await prisma.place.findUnique({
    where: { id: placeId, archived_at: null },
    select: {
      name: true,
      channels: {
        where: { type: "TELEGRAM" },
        orderBy: { created_at: "asc" },
        select: { id: true, label: true, meta: true },
      },
    },
  });
  if (!place) {
    notFound();
  }
  const session = await auth();

  return (
    <PlaceChats
      placeId={placeId}
      placeName={place.name}
      chats={place.channels.map(({ id, label, meta }) => ({
        id,
        name: label,
        url: telegramChatUrl(meta),
      }))}
      canUnlink={session?.user?.role === UserRole.SUPERADMIN}
    />
  );
}
