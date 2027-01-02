import { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import { after } from "next/server";
import { updateEvent } from "@/lib/bot/registrations";
import { errors } from "@/lib/error";
import { lockEventForRegistration } from "@/lib/locks";
import { log } from "@/lib/log";
import { refreshAnnouncements } from "@/lib/notifications/announcements";
import { notifyEventCancelled } from "@/lib/notifications/cancel";
import { notifyEventMoved } from "@/lib/notifications/moved";
import { notifyPromoted } from "@/lib/notifications/promotion";
import { lockActivePlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";

/**
 * Event changes shared by the web admin and the bot. Callers check first that
 * the user may manage the event's place and that the event is not cancelled.
 */
export async function changeEvent(
  req: Request,
  eventId: string,
  {
    start_at: startAt,
    ...data
  }: Omit<Prisma.EventUncheckedUpdateInput, "start_at"> & { start_at?: string },
) {
  const { event, previousStartAt, promotedUserIds } = await updateEvent(
    eventId,
    {
      ...data,
      ...(startAt && { start_at: await parseStartAt(eventId, startAt) }),
    },
  ).catch((err) => {
    // The template already has an event at that time.
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw errors.eventTimeTaken();
    }
    throw err;
  });
  after(async () => {
    for (const promotedId of promotedUserIds) {
      await notifyPromoted({ req, eventId, userId: promotedId });
    }
    await refreshAnnouncements(eventId);
    if (event.start_at.getTime() !== previousStartAt.getTime()) {
      try {
        await notifyEventMoved({
          req,
          eventId,
          from: previousStartAt,
          to: event.start_at,
          skipUserIds: promotedUserIds,
        });
      } catch (err) {
        log.error("notifyEventMoved failed", err, { event_id: eventId });
      }
    }
  });
  return event;
}

/**
 * Give a template's new banner to its upcoming events, except those with a
 * banner of their own. Call before saving the template, in the same
 * transaction. Returns the changed events, for `refreshLater`.
 */
export async function carryBannerToEvents(
  tx: Prisma.TransactionClient,
  templateId: string,
  bannerId: string | null,
): Promise<string[]> {
  // Locked, so another banner change or a new event can't slip in between.
  const [template] = await tx.$queryRaw<{ banner_id: string | null }[]>`
    SELECT banner_id FROM event_templates
    WHERE id = ${templateId} FOR NO KEY UPDATE
  `;
  const previous = template?.banner_id ?? null;
  if (!previous && !bannerId) {
    return [];
  }
  const events = await tx.event.updateManyAndReturn({
    where: {
      template_id: templateId,
      status: "SCHEDULED",
      start_at: { gt: new Date() },
      OR: [{ banner_id: null }, { banner_id: previous }],
    },
    data: { banner_id: bannerId },
    select: { id: true },
  });
  return events.map((event) => event.id);
}

/** Update posted announcements once the response is sent. */
export function refreshLater(eventIds: string[]) {
  after(async () => {
    // One at a time, to stay under Telegram's flood limit.
    for (const eventId of eventIds) {
      await refreshAnnouncements(eventId);
    }
  });
}

/** A time without an offset, as from a form field, is the venue's own. */
async function parseStartAt(eventId: string, raw: string): Promise<Date> {
  const current = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      start_at: true,
      place: { select: { timezone: true } },
    },
  });
  if (!current) {
    throw errors.eventNotFound();
  }
  const next = DateTime.fromISO(raw, { zone: current.place.timezone });
  if (!next.isValid) {
    throw errors.invalidStartAt();
  }
  const moved = next.toMillis() !== current.start_at.getTime();
  if (moved && next.toMillis() <= Date.now()) {
    throw errors.startInPast();
  }
  return next.toJSDate();
}

export async function cancelEvent(
  req: Request,
  eventId: string,
  reason: string,
) {
  const event = await prisma.$transaction(async (tx) => {
    // With sign-ups held back, everyone signed up is told, and only once.
    await lockEventForRegistration(tx, eventId);
    const { place_id: placeId } = await tx.event.findUniqueOrThrow({
      where: { id: eventId },
      select: { place_id: true },
    });
    await lockActivePlace(tx, placeId);
    const { count } = await tx.event.updateMany({
      where: { id: eventId, status: "SCHEDULED" },
      data: {
        status: "CANCELLED",
        cancel_reason: reason,
        cancelled_at: new Date(),
      },
    });
    if (count === 0) {
      throw errors.eventCancelled();
    }
    return await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  });
  after(async () => {
    await refreshAnnouncements(eventId);
    try {
      await notifyEventCancelled({ req, eventId, reason });
    } catch (err) {
      log.error("notifyEventCancelled failed", err, { event_id: eventId });
    }
  });
  return event;
}
