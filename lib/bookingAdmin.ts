import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { hoursOverlap } from "@/lib/bookingSlots";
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
