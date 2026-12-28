import type { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import { after } from "next/server";
import {
  allTaken,
  findSlot,
  lastBookableDate,
  type Slot,
  slotsForDay,
} from "@/lib/bookingSlots";
import { displayNameForUser, displayNameSelect } from "@/lib/bot/participants";
import { errors } from "@/lib/error";
import { getEventTimes, overlaps } from "@/lib/eventTime";
import { lockResourceForBooking, lockUserForBooking } from "@/lib/locks";
import { notifyBookingCancelled } from "@/lib/notifications/booking";
import { holdPlace, lockActivePlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";

const bookingInclude = {
  resource: {
    select: {
      name: true,
      place: {
        select: {
          id: true,
          name: true,
          timezone: true,
          booking_cancel_cutoff_minutes: true,
        },
      },
    },
  },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

const cancelUntil = (start: Date, cutoffMinutes: number) =>
  new Date(start.getTime() - cutoffMinutes * 60_000);

/** A booking as its own player sees it. */
function toPlayerBooking(b: BookingRow) {
  return {
    id: b.id,
    resource_id: b.resource_id,
    resource_name: b.resource.name,
    place_id: b.resource.place.id,
    place_name: b.resource.place.name,
    place_timezone: b.resource.place.timezone,
    start_at: b.start_at.toISOString(),
    end_at: b.end_at.toISOString(),
    cancel_until: cancelUntil(
      b.start_at,
      b.resource.place.booking_cancel_cutoff_minutes,
    ).toISOString(),
    status: b.status,
    note: b.note,
    cancel_reason: b.cancel_reason,
  };
}

/** Active bookings and blocks that share any time with the range. */
const overlapping = (resourceIds: string[], start: Date, end: Date) => ({
  resource_id: { in: resourceIds },
  status: "ACTIVE" as const,
  start_at: { lt: end },
  end_at: { gt: start },
});

/** Places whose online booking is on, with the first and last day offered. */
export async function listBookablePlaces(now: Date = new Date()) {
  const places = await prisma.place.findMany({
    where: { booking_enabled: true, archived_at: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, timezone: true, booking_days_ahead: true },
  });
  return places.map((p) => ({
    id: p.id,
    name: p.name,
    first_date: lastBookableDate(p.timezone, 0, now),
    last_date: lastBookableDate(p.timezone, p.booking_days_ahead, now),
  }));
}

/** Slots of a day and what is free in each. Never says who booked. */
export async function getDaySlots(
  placeId: string,
  date: string,
  now: Date = new Date(),
) {
  const place = await prisma.place.findUnique({
    where: { id: placeId, archived_at: null },
    include: {
      booking_hours: true,
      resources: {
        where: { active: true },
        orderBy: [{ sort_order: "asc" }, { name: "asc" }],
        select: { id: true, name: true },
      },
    },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  const offered =
    place.booking_enabled &&
    date <= lastBookableDate(place.timezone, place.booking_days_ahead, now);
  const slots: Slot[] = offered
    ? slotsForDay(place.booking_hours, place.timezone, date).filter(
        (slot) => slot.start > now,
      )
    : [];
  // Slots of a place never overlap, so the last one also ends last.
  const day = slots.length > 0 && {
    start: slots[0].start,
    end: slots[slots.length - 1].end,
  };
  const [taken, eventTimes] = day
    ? await Promise.all([
        prisma.booking.findMany({
          where: overlapping(
            place.resources.map((r) => r.id),
            day.start,
            day.end,
          ),
          select: { resource_id: true, start_at: true, end_at: true },
        }),
        getEventTimes(prisma, place, day),
      ])
    : [[], []];
  return {
    booking_enabled: place.booking_enabled,
    timezone: place.timezone,
    last_date: lastBookableDate(place.timezone, place.booking_days_ahead, now),
    resources: place.resources,
    slots: slots.map((slot) => ({
      start_at: slot.start.toISOString(),
      end_at: slot.end.toISOString(),
      free_resource_ids: place.resources
        .filter(
          (r) =>
            !eventTimes.some((event) => overlaps(event, slot)) &&
            !taken.some(
              (b) =>
                b.resource_id === r.id &&
                b.start_at < slot.end &&
                b.end_at > slot.start,
            ),
        )
        .map((r) => r.id),
    })),
  };
}

export type BookableDaySummary = {
  date: string;
  start_at: string;
  end_at: string;
  slot_count: number;
};

/** Days in a range that still have at least one bookable slot. */
export async function listBookableDaysInRange(
  placeId: string,
  from: Date,
  to: Date,
  now: Date = new Date(),
): Promise<BookableDaySummary[]> {
  const place = await prisma.place.findUnique({
    where: { id: placeId, archived_at: null },
    include: {
      booking_hours: true,
      resources: {
        where: { active: true },
        select: { id: true },
      },
    },
  });
  if (!place?.booking_enabled || place.resources.length === 0) {
    return [];
  }

  const tz = place.timezone;
  const lastDate = lastBookableDate(tz, place.booking_days_ahead, now);
  const resourceIds = place.resources.map((r) => r.id);
  const dayStart = DateTime.fromJSDate(from, { zone: tz }).startOf("day");
  const dayEnd = DateTime.fromJSDate(to, { zone: tz }).startOf("day");
  if (dayEnd < dayStart) {
    return [];
  }

  const rangeStart = dayStart.toJSDate();
  const rangeEnd = dayEnd.plus({ days: 1 }).toJSDate();
  const [taken, eventTimes] = await Promise.all([
    prisma.booking.findMany({
      where: overlapping(resourceIds, rangeStart, rangeEnd),
      select: { resource_id: true, start_at: true, end_at: true },
    }),
    getEventTimes(prisma, place, { start: rangeStart, end: rangeEnd }),
  ]);

  const freeInSlot = (slot: Slot) =>
    place.resources.some(
      (r) =>
        !eventTimes.some((event) => overlaps(event, slot)) &&
        !taken.some(
          (b) =>
            b.resource_id === r.id &&
            b.start_at < slot.end &&
            b.end_at > slot.start,
        ),
    );

  const out: BookableDaySummary[] = [];
  for (let day = dayStart; day <= dayEnd; day = day.plus({ days: 1 })) {
    const date = day.toFormat("yyyy-MM-dd");
    if (date > lastDate) {
      break;
    }
    const slots = slotsForDay(place.booking_hours, tz, date).filter(
      (slot) => slot.start > now,
    );
    const bookable = slots.filter(freeInSlot);
    if (bookable.length === 0) {
      continue;
    }
    const [first] = bookable;
    const last = bookable[bookable.length - 1];
    out.push({
      date,
      start_at: first.start.toISOString(),
      end_at: last.end.toISOString(),
      slot_count: bookable.length,
    });
  }
  return out;
}

/** Times ahead with no free table, for everyone. Never says who or why. */
export async function listBusyTimes(
  place: { id: string; booking_enabled: boolean },
  from: Date,
  to: Date,
) {
  if (!place.booking_enabled) {
    return [];
  }
  const resources = await prisma.resource.findMany({
    where: { place_id: place.id, active: true },
    select: { id: true },
  });
  const now = new Date();
  const taken = await prisma.booking.findMany({
    where: overlapping(
      resources.map((r) => r.id),
      from > now ? from : now,
      to,
    ),
    select: { start_at: true, end_at: true },
  });
  return allTaken(
    taken.map((b) => ({ start: b.start_at, end: b.end_at })),
    resources.length,
  ).map(({ start, end }) => ({
    start_at: start.toISOString(),
    end_at: end.toISOString(),
  }));
}

/** Book a slot. Asking again for a slot the player has returns that booking. */
export async function bookSlot(
  userId: string,
  input: { resource_id: string; start_at: Date; note?: string | null },
) {
  const { resource_id: resourceId, start_at: start } = input;
  return await prisma.$transaction(async (tx) => {
    const resource = await tx.resource.findUnique({
      where: { id: resourceId },
      include: { place: { include: { booking_hours: true } } },
    });
    if (!resource) {
      throw errors.resourceNotFound();
    }
    const { place } = resource;
    const active = await holdPlace(tx, place.id);
    // Always the player first, then the resource, so requests can't deadlock.
    await lockUserForBooking(tx, place.id, userId);
    await lockResourceForBooking(tx, resourceId);

    const own = await tx.booking.findFirst({
      where: {
        resource_id: resourceId,
        user_id: userId,
        start_at: start,
        status: "ACTIVE",
      },
      include: bookingInclude,
    });
    if (own) {
      return toPlayerBooking(own);
    }

    const now = new Date();
    if (!place.booking_enabled || !active || !resource.active) {
      throw errors.bookingClosed();
    }
    const slot =
      start > now &&
      findSlot(
        place.booking_hours,
        place.timezone,
        start,
        place.booking_days_ahead,
        now,
      );
    if (!slot) {
      throw errors.slotNotOffered();
    }
    const upcoming = await tx.booking.count({
      where: {
        user_id: userId,
        type: "PLAYER",
        status: "ACTIVE",
        start_at: { gt: now },
        resource: { place_id: place.id },
      },
    });
    if (upcoming >= place.max_bookings_per_user) {
      throw errors.bookingLimitReached(place.max_bookings_per_user);
    }
    const taken = await tx.booking.findFirst({
      where: overlapping([resourceId], slot.start, slot.end),
      select: { id: true },
    });
    if (taken || (await getEventTimes(tx, place, slot)).length > 0) {
      throw errors.slotTaken();
    }
    const booking = await tx.booking.create({
      data: {
        resource_id: resourceId,
        start_at: slot.start,
        end_at: slot.end,
        type: "PLAYER",
        user_id: userId,
        created_by_id: userId,
        note: input.note || null,
      },
      include: bookingInclude,
    });
    return toPlayerBooking(booking);
  });
}

/** Bookings the player still has ahead, or is playing now. */
async function listOwnBookings(userId: string) {
  const bookings = await prisma.booking.findMany({
    where: { user_id: userId, status: "ACTIVE", end_at: { gt: new Date() } },
    orderBy: { start_at: "asc" },
    include: bookingInclude,
  });
  return bookings.map(toPlayerBooking);
}

/** Events ahead that the player is signed up for. */
async function listOwnEvents(userId: string) {
  const regs = await prisma.registration.findMany({
    where: {
      user_id: userId,
      event: { status: "SCHEDULED", start_at: { gt: new Date() } },
    },
    orderBy: { event: { start_at: "asc" } },
    select: {
      status: true,
      event: {
        select: {
          id: true,
          title: true,
          start_at: true,
          place: { select: { id: true, name: true, timezone: true } },
        },
      },
    },
  });
  return regs.map(({ status, event }) => ({
    id: event.id,
    title: event.title,
    start_at: event.start_at.toISOString(),
    place_id: event.place.id,
    place_name: event.place.name,
    place_timezone: event.place.timezone,
    status,
  }));
}

/** Everything the player has ahead: table bookings and events. */
export async function listOwnPlans(userId: string) {
  const [bookings, events] = await Promise.all([
    listOwnBookings(userId),
    listOwnEvents(userId),
  ]);
  return { bookings, events };
}

/** A player cancels their own booking. Repeating it changes nothing. */
export async function cancelOwnBooking(userId: string, bookingId: string) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, user_id: userId },
    include: {
      resource: {
        select: {
          place: { select: { booking_cancel_cutoff_minutes: true } },
        },
      },
    },
  });
  if (!booking) {
    throw errors.bookingNotFound();
  }
  const cutoff = booking.resource.place.booking_cancel_cutoff_minutes;
  const now = new Date();
  if (
    booking.status === "ACTIVE" &&
    now > cancelUntil(booking.start_at, cutoff)
  ) {
    throw errors.bookingCancelTooLate(cutoff);
  }
  await prisma.booking.updateMany({
    where: { id: bookingId, status: "ACTIVE" },
    data: { status: "CANCELLED", cancelled_at: now },
  });
}

/** A time without an offset, as from a form field, is the place's own. */
function parseTime(raw: string, timezone: string): Date {
  const time = DateTime.fromISO(raw, { zone: timezone });
  if (!time.isValid) {
    throw errors.invalidPayload("booking", { time: raw });
  }
  return time.toJSDate();
}

/**
 * Staff take resources for any range, inside booking hours or not: `STAFF` for
 * a person, e.g. by phone, `BLOCK` for a tournament, training or repair.
 * Without `resource_ids` it is the whole place. All or nothing: anything
 * already booked in that time is returned, for staff to sort out first.
 */
export async function reserveByStaff(
  placeId: string,
  staffId: string,
  input: {
    type: "STAFF" | "BLOCK";
    resource_ids?: string[];
    start_at: string;
    end_at: string;
    note: string;
  },
) {
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    include: { resources: { select: { id: true } } },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  const start = parseTime(input.start_at, place.timezone);
  const end = parseTime(input.end_at, place.timezone);
  if (end <= start || end <= new Date()) {
    throw errors.invalidBookingRange();
  }
  const all = place.resources.map((r) => r.id);
  // Sorted, so two requests lock in the same order and can't deadlock.
  const ids = [...new Set(input.resource_ids ?? all)].sort();
  if (ids.length === 0 || ids.some((id) => !all.includes(id))) {
    throw errors.resourceNotFound();
  }

  return await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, placeId);
    for (const id of ids) {
      await lockResourceForBooking(tx, id);
    }
    const conflicts = await tx.booking.findMany({
      where: overlapping(ids, start, end),
      orderBy: { start_at: "asc" },
      include: staffInclude,
    });
    if (conflicts.length > 0) {
      throw errors.bookingConflict(conflicts.map(toStaffBooking));
    }
    // Blocking the time of an event is harmless; giving it to someone isn't.
    if (
      input.type === "STAFF" &&
      (await getEventTimes(tx, place, { start, end })).length > 0
    ) {
      throw errors.eventAtThatTime();
    }
    const created = await tx.booking.createManyAndReturn({
      data: ids.map((id) => ({
        resource_id: id,
        start_at: start,
        end_at: end,
        type: input.type,
        created_by_id: staffId,
        note: input.note,
      })),
      include: staffInclude,
    });
    return created.map(toStaffBooking);
  });
}

const staffInclude = {
  resource: { select: { name: true } },
  user: { select: displayNameSelect },
} satisfies Prisma.BookingInclude;

function toStaffBooking(
  b: Prisma.BookingGetPayload<{ include: typeof staffInclude }>,
) {
  return {
    id: b.id,
    resource_id: b.resource_id,
    resource_name: b.resource.name,
    start_at: b.start_at.toISOString(),
    end_at: b.end_at.toISOString(),
    type: b.type,
    player_name: b.user && displayNameForUser(b.user),
    note: b.note,
  };
}

/** Bookings and blocks of a place, with names, and its events. Staff only. */
export async function listPlaceBookings(placeId: string, from: Date, to: Date) {
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    select: { id: true, timezone: true },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  const [bookings, events] = await Promise.all([
    prisma.booking.findMany({
      where: {
        resource: { place_id: placeId },
        status: "ACTIVE",
        start_at: { lt: to },
        end_at: { gt: from },
      },
      orderBy: [{ start_at: "asc" }, { resource: { sort_order: "asc" } }],
      include: staffInclude,
    }),
    getEventTimes(prisma, place, { start: from, end: to }),
  ]);
  return {
    bookings: bookings.map(toStaffBooking),
    events: events.map((e) => ({
      title: e.title,
      planned: e.planned,
      start_at: e.start.toISOString(),
      end_at: e.end.toISOString(),
    })),
  };
}

/** Staff cancel bookings or lift blocks; players get a private message. */
export async function cancelByStaff(
  req: Request,
  placeId: string,
  input: { booking_ids: string[]; reason?: string },
) {
  const cancelled = await prisma.booking.updateManyAndReturn({
    where: {
      id: { in: input.booking_ids },
      status: "ACTIVE",
      resource: { place_id: placeId },
    },
    data: {
      status: "CANCELLED",
      cancelled_at: new Date(),
      cancel_reason: input.reason ?? null,
    },
    select: { id: true, user_id: true },
  });
  after(async () => {
    for (const { id: bookingId, user_id: userId } of cancelled) {
      if (userId) {
        await notifyBookingCancelled({ req, bookingId, userId });
      }
    }
  });
  return cancelled.map((b) => b.id);
}
