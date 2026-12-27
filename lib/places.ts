import { Prisma } from "@prisma/client";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

/**
 * Upcoming events keep their saved start time, so moving the place to another
 * timezone would make templates create a second copy of each.
 */
export async function hasUpcomingEvents(placeId: string): Promise<boolean> {
  const event = await prisma.event.findFirst({
    where: {
      place_id: placeId,
      status: "SCHEDULED",
      start_at: { gt: new Date() },
    },
    select: { id: true },
  });
  return event !== null;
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
