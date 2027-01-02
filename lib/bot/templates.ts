import { lockActivePlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { dateToLocalTime, localTimeToDate } from "@/lib/templates";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { toPublicBanner } from "@/lib/banners";
import type { TemplateDto } from "@/lib/bot/types";

export function toTemplateDto(
  row: {
    id: string;
    place_id: string;
    title: string;
    description: string | null;
    info_url: string | null;
    banner: {
      id: string;
      kind: "URL" | "TELEGRAM";
      value: string;
    } | null;
    days_of_week: number[];
    local_time: Date;
    duration_minutes: number | null;
    capacity: number | null;
    reserve_capacity: number | null;
    announce_offset_minutes: number;
    enabled: boolean;
    place: { name: string; timezone: string };
  },
  /** Telegram file ids are for the bot's admin menu only. */
  includeValue = false,
): TemplateDto {
  return {
    id: row.id,
    place_id: row.place_id,
    place_name: row.place.name,
    place_timezone: row.place.timezone,
    title: row.title,
    description: row.description,
    info_url: row.info_url,
    banner: row.banner
      ? {
          ...toPublicBanner(row.banner),
          ...(includeValue && { value: row.banner.value }),
        }
      : null,
    days_of_week: row.days_of_week,
    local_time: `${dateToLocalTime(row.local_time)}:00`,
    duration_minutes: row.duration_minutes,
    capacity: row.capacity,
    reserve_capacity: row.reserve_capacity,
    announce_offset_minutes: row.announce_offset_minutes,
    enabled: row.enabled,
  };
}

const templateInclude = {
  place: { select: { name: true, timezone: true } },
  banner: { select: { id: true, kind: true, value: true } },
} as const;

export async function listActiveTemplates(): Promise<TemplateDto[]> {
  const rows = await prisma.eventTemplate.findMany({
    where: { enabled: true },
    include: templateInclude,
    orderBy: [{ place: { name: "asc" } }, { title: "asc" }],
  });
  return rows.map((row) => toTemplateDto(row));
}

export async function listTemplatesForChat(
  chatId: number,
): Promise<TemplateDto[]> {
  const target = String(chatId);
  const rows = await prisma.eventTemplate.findMany({
    where: {
      place: {
        archived_at: null,
        channels: {
          some: { type: "TELEGRAM", target },
        },
      },
    },
    include: templateInclude,
    orderBy: [{ place: { name: "asc" } }, { title: "asc" }],
  });
  return rows.map((row) => toTemplateDto(row));
}

export async function listTemplatesForPlace(
  placeId: string,
): Promise<TemplateDto[]> {
  const rows = await prisma.eventTemplate.findMany({
    where: { place_id: placeId },
    include: templateInclude,
    orderBy: [{ days_of_week: "asc" }, { local_time: "asc" }],
  });
  return rows.map((row) => toTemplateDto(row, true));
}

export async function createTemplateForTelegramAdmin(input: {
  telegramUserId: number;
  placeId: string;
  body: {
    title: string;
    description?: string | null;
    info_url?: string | null;
    days_of_week: number[];
    local_time: string;
    duration_minutes?: number | null;
    capacity?: number | null;
    reserve_capacity?: number | null;
    announce_offset_minutes?: number;
    enabled?: boolean;
  };
}): Promise<TemplateDto | null> {
  const allowed = await isTelegramUserPlaceAdmin(
    input.telegramUserId,
    input.placeId,
  );
  if (!allowed) {
    return null;
  }
  const place = await prisma.place.findUnique({ where: { id: input.placeId } });
  if (!place) {
    return null;
  }
  const data = input.body;
  const row = await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, input.placeId);
    return await tx.eventTemplate.create({
      data: {
        place_id: input.placeId,
        title: data.title,
        description: data.description ?? null,
        info_url: data.info_url ?? null,
        days_of_week: data.days_of_week,
        local_time: localTimeToDate(data.local_time),
        duration_minutes: data.duration_minutes ?? null,
        capacity: data.capacity ?? null,
        reserve_capacity: data.reserve_capacity ?? null,
        announce_offset_minutes: data.announce_offset_minutes ?? 1440,
        enabled: data.enabled ?? true,
      },
      include: templateInclude,
    });
  });
  return toTemplateDto(row);
}
