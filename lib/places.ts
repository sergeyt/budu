import { Prisma } from "@prisma/client";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

/**
 * Upcoming events keep their saved start time, so moving the place to another
 * timezone would make templates create a second copy of each. Bookings would
 * likewise no longer match the slots.
 */
export async function hasUpcoming(placeId: string): Promise<boolean> {
  const now = new Date();
  const [event, booking] = await Promise.all([
    prisma.event.findFirst({
      where: {
        place_id: placeId,
        status: "SCHEDULED",
        start_at: { gt: now },
      },
      select: { id: true },
    }),
    prisma.booking.findFirst({
      where: {
        resource: { place_id: placeId },
        status: "ACTIVE",
        end_at: { gt: now },
      },
      select: { id: true },
    }),
  ]);
  return event !== null || booking !== null;
}

export async function rejectTakenName<T>(save: Promise<T>): Promise<T> {
  try {
    return await save;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw errors.placeNameTaken();
    }
    throw err;
  }
}
