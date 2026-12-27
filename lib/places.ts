import { Prisma } from "@prisma/client";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

/**
 * Upcoming events keep their saved start time, so moving the place to another
 * timezone would make templates create a second copy of each. Bookings would
 * likewise no longer match the slots.
 */
export async function hasUpcoming(
  placeId: string,
  db: Prisma.TransactionClient = prisma,
): Promise<boolean> {
  const now = new Date();
  const [event, booking] = await Promise.all([
    db.event.findFirst({
      where: {
        place_id: placeId,
        status: "SCHEDULED",
        start_at: { gt: now },
      },
      select: { id: true },
    }),
    db.booking.findFirst({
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

/** For changes that plan nothing new; those use `lockActivePlace`. */
export async function rejectArchived(placeId: string): Promise<void> {
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    select: { archived_at: true },
  });
  if (place?.archived_at) {
    throw errors.placeArchived();
  }
}

/**
 * Whether the place is active, and keeps it so until the transaction ends:
 * archiving waits for it, and it waits for archiving.
 */
export async function holdPlace(
  tx: Prisma.TransactionClient,
  placeId: string,
): Promise<boolean> {
  const [place] = await tx.$queryRaw<{ archived_at: Date | null }[]>`
    SELECT archived_at FROM places WHERE id = ${placeId} FOR SHARE
  `;
  if (!place) {
    throw errors.placeNotFound();
  }
  return place.archived_at === null;
}

/** Call before planning anything at a place, in the same transaction. */
export async function lockActivePlace(
  tx: Prisma.TransactionClient,
  placeId: string,
): Promise<void> {
  if (!(await holdPlace(tx, placeId))) {
    throw errors.placeArchived();
  }
}

/** Makes `holdPlace` in other transactions wait until this one ends. */
async function lockPlace(tx: Prisma.TransactionClient, placeId: string) {
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT id FROM places WHERE id = ${placeId} FOR UPDATE
  `;
  if (rows.length === 0) {
    throw errors.placeNotFound();
  }
}

export async function archivePlace(placeId: string) {
  return await prisma.$transaction(async (tx) => {
    await lockPlace(tx, placeId);
    const activeTemplate = await tx.eventTemplate.findFirst({
      where: { place_id: placeId, enabled: true },
      select: { id: true },
    });
    if (activeTemplate || (await hasUpcoming(placeId, tx))) {
      throw errors.placeInUse();
    }
    return await tx.place.update({
      where: { id: placeId },
      data: { archived_at: new Date() },
    });
  });
}

export async function restorePlace(placeId: string) {
  return await prisma.$transaction(async (tx) => {
    await lockPlace(tx, placeId);
    return await tx.place.update({
      where: { id: placeId },
      data: { archived_at: null },
    });
  });
}

/** Places with any event or booking, even a past one. */
export const placeHistory = {
  OR: [
    { events: { some: {} } },
    { resources: { some: { bookings: { some: {} } } } },
  ],
} satisfies Prisma.PlaceWhereInput;

/**
 * Delete a place and everything in it, without telling its players. One with
 * history also needs its name, so it can't be lost to a stray click.
 */
export async function deletePlace(
  placeId: string,
  confirmName?: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockPlace(tx, placeId);
    const used = await tx.place.findFirst({
      where: { id: placeId, ...placeHistory },
      select: { name: true },
    });
    if (used && used.name !== confirmName) {
      throw errors.placeHasHistory();
    }
    // A table with bookings can't be deleted along with its place.
    await tx.booking.deleteMany({ where: { resource: { place_id: placeId } } });
    await tx.place.delete({ where: { id: placeId } });
  });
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
