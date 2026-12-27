import type { Event, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lockEventForRegistration } from "@/lib/locks";
import {
  decideRegistrationStatus,
  shouldPromoteFromWaitlist,
} from "@/lib/registration";
import { canRegisterNow } from "@/lib/util";
import type {
  AnnouncementRefDto,
  CancelOutcomeDto,
  RegisterOutcomeDto,
} from "@/lib/bot/types";

export async function getAnnouncements(
  eventId: string,
): Promise<AnnouncementRefDto[]> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { announcements: true },
  });
  if (!event?.announcements || !Array.isArray(event.announcements)) {
    return [];
  }
  return event.announcements as AnnouncementRefDto[];
}

export async function upsertAnnouncement(
  eventId: string,
  ref: AnnouncementRefDto,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockEventForRegistration(tx, eventId);
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: { announcements: true },
    });
    const current = Array.isArray(event?.announcements)
      ? (event.announcements as AnnouncementRefDto[])
      : [];
    const next = [...current.filter((a) => a.chatId !== ref.chatId), ref];
    await tx.event.update({
      where: { id: eventId },
      data: { announcements: next as Prisma.InputJsonValue },
    });
  });
}

export async function registerUserForEvent(
  eventId: string,
  userId: string,
): Promise<RegisterOutcomeDto> {
  return await prisma.$transaction(async (tx) => {
    await lockEventForRegistration(tx, eventId);

    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return { ok: false, reason: "EVENT_NOT_FOUND" };
    }
    if (event.status === "CANCELLED") {
      return { ok: false, reason: "EVENT_CANCELLED" };
    }

    const existing = await tx.registration.findUnique({
      where: { userId_eventId: { userId, eventId } },
      select: { status: true },
    });
    if (existing) {
      return {
        ok: true,
        status: existing.status,
        alreadyRegistered: true,
      };
    }
    if (!canRegisterNow(event.startAt)) {
      return { ok: false, reason: "WINDOW_CLOSED" };
    }

    const [confirmedCount, reserveCount] = await Promise.all([
      tx.registration.count({ where: { eventId, status: "CONFIRMED" } }),
      tx.registration.count({ where: { eventId, status: "RESERVED" } }),
    ]);

    const status = decideRegistrationStatus({
      confirmedCount,
      reserveCount,
      confirmedCap: event.capacity,
      reserveCap: event.reserveCapacity,
    });
    if (status === "FULL") {
      return { ok: false, reason: "FULL" };
    }

    await tx.registration.create({
      data: { userId, eventId, status },
    });
    return { ok: true, status, alreadyRegistered: false };
  });
}

/**
 * Give free places to waiting players in sign-up order. Call with the event
 * lock held. Nobody is promoted once the event is cancelled or has started.
 */
async function promoteWaitlist(
  tx: Prisma.TransactionClient,
  event: Event,
  limit?: number,
): Promise<string[]> {
  if (event.status === "CANCELLED" || event.startAt.getTime() <= Date.now()) {
    return [];
  }
  const confirmedCount = await tx.registration.count({
    where: { eventId: event.id, status: "CONFIRMED" },
  });
  const waiting = await tx.registration.findMany({
    where: { eventId: event.id, status: "RESERVED" },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  const promoted = waiting.filter((_, i) =>
    shouldPromoteFromWaitlist({
      confirmedCount: confirmedCount + i,
      confirmedCap: event.capacity,
    }),
  );
  await tx.registration.updateMany({
    where: { id: { in: promoted.map((r) => r.id) } },
    data: { status: "CONFIRMED" },
  });
  return promoted.map((r) => r.userId);
}

/** Edit an event; extra places go straight to waiting players. */
export async function updateEvent(
  eventId: string,
  data: Prisma.EventUpdateInput,
): Promise<{ event: Event; previousStartAt: Date; promotedUserIds: string[] }> {
  return await prisma.$transaction(async (tx) => {
    await lockEventForRegistration(tx, eventId);
    const { startAt: previousStartAt } = await tx.event.findUniqueOrThrow({
      where: { id: eventId },
      select: { startAt: true },
    });
    const event = await tx.event.update({ where: { id: eventId }, data });
    const promotedUserIds = await promoteWaitlist(tx, event);
    return { event, previousStartAt, promotedUserIds };
  });
}

export async function cancelRegistration(
  eventId: string,
  userId: string,
): Promise<CancelOutcomeDto> {
  return await prisma.$transaction(async (tx) => {
    await lockEventForRegistration(tx, eventId);

    const deleted = await tx.registration.deleteMany({
      where: { userId, eventId },
    });
    if (deleted.count === 0) {
      return { unregistered: false, promotedUserId: null };
    }

    const event = await tx.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return { unregistered: true, promotedUserId: null };
    }
    const [promotedUserId = null] = await promoteWaitlist(tx, event, 1);
    return { unregistered: true, promotedUserId };
  });
}
