import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PlaceDto } from "@/lib/bot/types";

function toPlaceDto(p: {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  info_url: string | null;
}): PlaceDto {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    location: p.location,
    info_url: p.info_url,
  };
}

export async function findPlaceById(id: string): Promise<PlaceDto | null> {
  const place = await prisma.place.findUnique({ where: { id } });
  return place ? toPlaceDto(place) : null;
}

export async function linkTelegramChatToPlace(input: {
  placeId: string;
  chatId: number;
  label: string | null;
  /** Set for public chats only; the website links to them. */
  username?: string | null;
}): Promise<void> {
  const target = String(input.chatId);
  const meta = input.username ? { username: input.username } : Prisma.DbNull;
  await prisma.placeNotificationChannel.upsert({
    where: {
      place_id_type_target: {
        place_id: input.placeId,
        type: "TELEGRAM",
        target,
      },
    },
    create: {
      place_id: input.placeId,
      type: "TELEGRAM",
      target,
      label: input.label,
      meta,
    },
    update: { label: input.label, meta },
  });
}

export async function unlinkTelegramChatFromPlace(input: {
  placeId: string;
  chatId: number;
}): Promise<boolean> {
  const target = String(input.chatId);
  const deleted = await prisma.placeNotificationChannel.deleteMany({
    where: {
      place_id: input.placeId,
      type: "TELEGRAM",
      target,
    },
  });
  return deleted.count > 0;
}

export async function placesLinkedToChat(chatId: number): Promise<PlaceDto[]> {
  const target = String(chatId);
  const rows = await prisma.place.findMany({
    where: {
      archived_at: null,
      channels: {
        some: { type: "TELEGRAM", target },
      },
    },
    orderBy: { name: "asc" },
  });
  return rows.map(toPlaceDto);
}
