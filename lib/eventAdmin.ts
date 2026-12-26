import { after } from "next/server";
import { updateEvent } from "@/lib/bot/registrations";
import { log } from "@/lib/log";
import { refreshAnnouncements } from "@/lib/notifications/announcements";
import { notifyEventCancelled } from "@/lib/notifications/cancel";
import { notifyPromoted } from "@/lib/notifications/promotion";
import { prisma } from "@/lib/prisma";

/**
 * Event changes shared by the web admin and the bot. Callers check first that
 * the user may manage the event's place and that the event is not cancelled.
 */
export async function changeEvent(
  req: Request,
  eventId: string,
  data: Parameters<typeof updateEvent>[1],
) {
  const { event, promotedUserIds } = await updateEvent(eventId, data);
  after(async () => {
    for (const promotedId of promotedUserIds) {
      await notifyPromoted({ req, eventId, userId: promotedId });
    }
    await refreshAnnouncements(eventId);
  });
  return event;
}

export async function cancelEvent(
  req: Request,
  eventId: string,
  reason: string,
) {
  const event = await prisma.event.update({
    where: { id: eventId },
    data: {
      status: "CANCELLED",
      cancelReason: reason,
      cancelledAt: new Date(),
    },
  });
  after(async () => {
    await refreshAnnouncements(eventId);
    try {
      await notifyEventCancelled({ req, eventId, reason });
    } catch (err) {
      log.error("notifyEventCancelled failed", err, { eventId });
    }
  });
  return event;
}
