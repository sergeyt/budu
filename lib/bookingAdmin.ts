import { Prisma } from "@prisma/client";
import { DateTime } from "luxon";
import type { z } from "zod";
import { listPlaceBookings } from "@/lib/bookings";
import { hoursOverlap, slotsForDay } from "@/lib/bookingSlots";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";
import { dateToLocalTime, localTimeToDate } from "@/lib/templates";
import type { UpdateBookingSettings, UpdateResource } from "@/lib/validation";

/** What a place admin sees and edits about booking. */
export async function getBookingSettings(placeId: string) {
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    select: {
      timezone: true,
      booking_enabled: true,
      booking_days_ahead: true,
      max_bookings_per_user: true,
      booking_cancel_cutoff_minutes: true,
      booking_hours: {
        orderBy: [{ days_of_week: "asc" }, { opens_at: "asc" }],
      },
      resources: {
        orderBy: [{ sort_order: "asc" }, { name: "asc" }],
        select: { id: true, name: true, sort_order: true, active: true },
      },
    },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  return {
    ...place,
    booking_hours: place.booking_hours.map((h) => ({
      days_of_week: h.days_of_week,
      opens_at: dateToLocalTime(h.opens_at),
      closes_at: dateToLocalTime(h.closes_at),
      slot_minutes: h.slot_minutes,
    })),
  };
}

/** One day at the place, with names; today unless `asked` is a valid date. */
export async function getBookingDay(placeId: string, asked?: string) {
  const settings = await getBookingSettings(placeId);
  const { timezone } = settings;
  const now = DateTime.now().setZone(timezone);
  const parsed = DateTime.fromISO(String(asked), { zone: timezone });
  const day = (parsed.isValid ? parsed : now).startOf("day");
  const date = day.toFormat("yyyy-MM-dd");
  const slots = slotsForDay(
    settings.booking_hours.map((h) => ({
      ...h,
      opens_at: localTimeToDate(h.opens_at),
      closes_at: localTimeToDate(h.closes_at),
    })),
    timezone,
    date,
  );
  // A place open past midnight still shows its whole evening.
  const midnight = day.plus({ days: 1 }).toMillis();
  const lastEnd = slots.at(-1)?.end.getTime() ?? midnight;
  const { bookings, events } = await listPlaceBookings(
    placeId,
    day.toJSDate(),
    new Date(Math.max(lastEnd, midnight)),
  );
  return {
    settings,
    date,
    today: now.toFormat("yyyy-MM-dd"),
    slots: slots.filter((slot) => slot.end > now.toJSDate()),
    bookings,
    events,
  };
}

/** `booking_hours`, when given, replaces the whole week. Bookings stay. */
export async function updateBookingSettings(
  placeId: string,
  { booking_hours: hours, ...settings }: z.infer<typeof UpdateBookingSettings>,
) {
  const rows = hours?.map((h) => ({
    ...h,
    opens_at: localTimeToDate(h.opens_at),
    closes_at: localTimeToDate(h.closes_at),
  }));
  if (rows && hoursOverlap(rows)) {
    throw errors.bookingHoursOverlap();
  }
  await prisma.place.update({
    where: { id: placeId },
    data: {
      ...settings,
      ...(rows && { booking_hours: { deleteMany: {}, create: rows } }),
    },
  });
  return await getBookingSettings(placeId);
}

async function rejectTakenName<T>(save: Promise<T>): Promise<T> {
  try {
    return await save;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw errors.resourceNameTaken();
    }
    throw err;
  }
}

/** Add resources after the existing ones, in the given order. */
export async function addResources(placeId: string, names: string[]) {
  const last = await prisma.resource.aggregate({
    where: { place_id: placeId },
    _max: { sort_order: true },
  });
  const from = (last._max.sort_order ?? 0) + 1;
  return await rejectTakenName(
    prisma.resource.createManyAndReturn({
      data: names.map((name, i) => ({
        place_id: placeId,
        name,
        sort_order: from + i,
      })),
      select: { id: true, name: true, sort_order: true, active: true },
    }),
  );
}

export async function updateResource(
  resourceId: string,
  data: z.infer<typeof UpdateResource>,
) {
  return await rejectTakenName(
    prisma.resource.update({
      where: { id: resourceId },
      data,
      select: { id: true, name: true, sort_order: true, active: true },
    }),
  );
}
