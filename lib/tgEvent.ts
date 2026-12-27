import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { findEventById, listParticipants } from "@/lib/bot/events";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

/** What the Mini App shows: the event, everyone on it, "me", and my rights. */
export async function loadTgEvent(eventId: string, telegramUserId?: number) {
  const [event, participants, me] = await Promise.all([
    findEventById(eventId),
    listParticipants(eventId),
    telegramUserId === undefined
      ? null
      : prisma.user.findUnique({
          where: { telegram_user_id: BigInt(telegramUserId) },
          select: { id: true },
        }),
  ]);
  if (!event) {
    throw errors.eventNotFound();
  }
  const mine = participants.find((p) => p.user_id === me?.id);
  return {
    event,
    participants,
    user_id: me?.id ?? null,
    myStatus: mine?.status ?? null,
    canEdit:
      telegramUserId !== undefined &&
      (await isTelegramUserPlaceAdmin(telegramUserId, event.place_id)),
  };
}
