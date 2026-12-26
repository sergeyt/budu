import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { displayNameForUser, displayNameSelect } from "@/lib/bot/participants";
import {
  cancelRegistration,
  registerUserForEvent,
} from "@/lib/bot/registrations";
import { refreshAnnouncements } from "@/lib/notifications/announcements";
import { notifyEventChange } from "@/lib/notifications/notify";
import { errorMiddleware, errors } from "@/lib/error";
import { log } from "@/lib/log";
import { fetchParticipants } from "@/lib/participants";

type Params = { id?: string };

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

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const { userId } = await requireUser();

  const outcome = await registerUserForEvent(eventId, userId);
  if (!outcome.ok) {
    throw registerErrors[outcome.reason]();
  }
  if (outcome.alreadyRegistered) {
    throw errors.alreadyRegistered();
  }

  // Runs after the response so a slow or failing notification channel never
  // blocks (or fails) the user-visible registration.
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
      log.error("notifyEventChange failed", err, { eventId, type: "register" });
    }
  });

  const regs = await fetchParticipants(eventId);
  return NextResponse.json(
    { ok: true, status: outcome.status, regs },
    { status: 201 },
  );
});

export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const { userId } = await requireUser();

  const { unregistered, promotedUserId } = await cancelRegistration(
    eventId,
    userId,
  );

  if (unregistered) {
    after(async () => {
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
          eventId,
          type: "unregister",
        });
      }
    });
  }

  const regs = await fetchParticipants(eventId);
  return {
    ok: true,
    unregistered,
    promoted: promotedUserId !== null,
    regs,
  };
});
