import {
  isTelegramSuperAdmin,
  isTelegramUserPlaceAdmin,
} from "@/lib/bot/admin";
import { listUpcomingEvents } from "@/lib/bot/events";
import { findPlaceById } from "@/lib/bot/places";
import { listTemplatesForPlace } from "@/lib/bot/templates";
import type { AdminPlaceDto } from "@/lib/bot/types";
import { errors } from "@/lib/error";

/** Everything the bot's `/admin` menu shows for one place. */
export async function getAdminPlace(
  telegramUserId: number,
  placeId: string,
): Promise<AdminPlaceDto> {
  if (!(await isTelegramUserPlaceAdmin(telegramUserId, placeId))) {
    throw errors.forbidden();
  }
  const place = await findPlaceById(placeId);
  if (!place) {
    throw errors.placeNotFound();
  }
  const [isSuperAdmin, events, templates] = await Promise.all([
    isTelegramSuperAdmin(telegramUserId),
    listUpcomingEvents(placeId, 10),
    listTemplatesForPlace(placeId),
  ]);
  return { place, is_super_admin: isSuperAdmin, events, templates };
}
