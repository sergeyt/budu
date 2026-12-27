import type { Prisma } from "@prisma/client";
import { errors } from "@/lib/error";
import { lockResourceForBooking } from "@/lib/locks";
import { nextOccurrencesUtc } from "@/lib/templates";

const DAY_MS = 24 * 60 * 60 * 1000;

export type TimeRange = { start: Date; end: Date };
export type EventTime = TimeRange & {
  title: string;
  /** From a schedule; the event itself isn't created yet. */
  planned: boolean;
};

/** An event without a length counts as an hour, as in the calendar. */
function eventRange(e: {
  start_at: Date;
  duration_minutes: number | null;
}): TimeRange {
  return {
    start: e.start_at,
    end: new Date(e.start_at.getTime() + (e.duration_minutes ?? 60) * 60_000),
  };
}

export const overlaps = (a: TimeRange, b: TimeRange) =>
  a.start < b.end && a.end > b.start;

/**
 * When events use the place between `from` and `to`. An event takes all of
 * the place's resources. Weekly events are created only days ahead, so times
 * a schedule will still fill count too.
 */
export async function getEventTimes(
  db: Prisma.TransactionClient,
  place: { id: string; timezone: string },
  range: TimeRange,
): Promise<EventTime[]> {
  const events = await db.$queryRaw<
    { title: string; start_at: Date; duration_minutes: number | null }[]
  >`
    SELECT title, start_at, duration_minutes
    FROM events
    WHERE place_id = ${place.id}
      AND status = 'SCHEDULED'
      AND start_at < ${range.end.toISOString()}::timestamp
      AND start_at + COALESCE(duration_minutes, 60) * INTERVAL '1 minute'
          > ${range.start.toISOString()}::timestamp
  `;

  const now = new Date();
  const templates = await db.eventTemplate.findMany({
    where: { place_id: place.id, enabled: true },
  });
  const planned = templates.flatMap((tpl) => {
    const length = (tpl.duration_minutes ?? 60) * 60_000;
    // Only future times will still get an event.
    const from = new Date(
      Math.max(range.start.getTime() - length, now.getTime()),
    );
    return nextOccurrencesUtc({
      daysOfWeek: tpl.days_of_week,
      localTime: tpl.local_time,
      timezone: place.timezone,
      fromUtc: from,
      daysAhead: Math.max(
        0,
        Math.ceil((range.end.getTime() - from.getTime()) / DAY_MS) + 1,
      ),
    }).map((start) => ({
      title: tpl.title,
      template_id: tpl.id,
      template_slot: start,
      ...eventRange({
        start_at: start,
        duration_minutes: tpl.duration_minutes,
      }),
    }));
  });
  // A time that has its event is already counted, wherever it was moved, or
  // is free again because the event was cancelled.
  const created = await db.event.findMany({
    where: {
      template_id: { in: templates.map((tpl) => tpl.id) },
      template_slot: { in: planned.map((p) => p.template_slot) },
    },
    select: { template_id: true, template_slot: true },
  });
  const key = (e: { template_id: string | null; template_slot: Date | null }) =>
    `${e.template_id} ${e.template_slot?.getTime()}`;
  const done = new Set(created.map(key));

  return [
    ...events.map((e) => ({
      title: e.title,
      planned: false,
      ...eventRange(e),
    })),
    ...planned
      .filter((p) => !done.has(key(p)))
      .map(({ title, start, end }) => ({ title, planned: true, start, end })),
  ].filter((busy) => overlaps(busy, range));
}

/**
 * Refuse an event over time that people have booked. Call in the transaction
 * that saves the event. A booking the event already overlapped `before` is no
 * reason to refuse; nor is time staff blocked themselves.
 */
export async function rejectBookedEventTime(
  tx: Prisma.TransactionClient,
  event: { place_id: string; start_at: Date; duration_minutes: number | null },
  before?: { start_at: Date; duration_minutes: number | null },
): Promise<void> {
  const resources = await tx.resource.findMany({
    where: { place_id: event.place_id },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  for (const { id } of resources) {
    await lockResourceForBooking(tx, id);
  }
  const range = eventRange(event);
  const booked = await tx.booking.findMany({
    where: {
      resource: { place_id: event.place_id },
      status: "ACTIVE",
      type: { not: "BLOCK" },
      start_at: { lt: range.end },
      end_at: { gt: range.start },
    },
    select: { start_at: true, end_at: true },
  });
  const old = before && eventRange(before);
  if (
    booked.some(
      (b) => !old || !overlaps(old, { start: b.start_at, end: b.end_at }),
    )
  ) {
    throw errors.eventTimeBooked();
  }
}
