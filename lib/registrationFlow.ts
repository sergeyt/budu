import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { displayNameForUser, displayNameSelect } from "@/lib/bot/participants";
import {
  cancelRegistration,
  registerUserForEvent,
} from "@/lib/bot/registrations";
import type { CancelOutcomeDto } from "@/lib/bot/types";
import { errors } from "@/lib/error";
import { log } from "@/lib/log";
import { refreshAnnouncements } from "@/lib/notifications/announcements";
import { notifyEventChange } from "@/lib/notifications/notify";
import { notifyPromoted } from "@/lib/notifications/promotion";

/**
 * Sign-up and cancellation for the web page and the Mini App: change the
 * registration, then update channels once the response has been sent.
 */

const registerErrors = {
  EVENT_NOT_FOUND: errors.eventNotFound,
  EVENT_CANCELLED: errors.eventCancelled,
  WINDOW_CLOSED: errors.registrationWindowClosed,
  FULL: errors.eventAndReserveFull,
};

async function actorName(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: displayNameSelect,
  });
  return user ? displayNameForUser(user) : null;
}

export async function registerAndNotify(
  req: Request,
  eventId: string,
  userId: string,
) {
  const outcome = await registerUserForEvent(eventId, userId);
  if (!outcome.ok) {
    throw registerErrors[outcome.reason]();
  }
  if (!outcome.already_registered) {
    after(async () => {
      await refreshAnnouncements(eventId);
      try {
        await notifyEventChange({
          req,
          eventId,
          type: outcome.status === "CONFIRMED" ? "REGISTERED" : "WAITLISTED",
          actor: await actorName(userId),
        });
      } catch (err) {
        log.error("notifyEventChange failed", err, {
          event_id: eventId,
          type: "register",
        });
      }
    });
  }
  return outcome;
}

export async function cancelAndNotify(
  req: Request,
  eventId: string,
  userId: string,
): Promise<CancelOutcomeDto> {
  const outcome = await cancelRegistration(eventId, userId);
  const { unregistered, promoted_user_id: promotedUserId } = outcome;
  if (unregistered) {
    after(async () => {
      if (promotedUserId) {
        await notifyPromoted({ req, eventId, userId: promotedUserId });
      }
      await refreshAnnouncements(eventId);
      try {
        await notifyEventChange({
          req,
          eventId,
          type: "UNREGISTERED",
          actor: await actorName(userId),
        });
        if (promotedUserId) {
          await notifyEventChange({
            req,
            eventId,
            type: "PROMOTED",
            actor: await actorName(promotedUserId),
          });
        }
      } catch (err) {
        log.error("notifyEventChange failed", err, {
          event_id: eventId,
          type: "unregister",
        });
      }
    });
  }
  return outcome;
}
