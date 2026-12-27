import { prisma } from "./db";

const PLACE_ZONE = "Europe/Moscow";

/** "YYYY-MM-DD" at the place. */
export const placeDate = (time: Date | number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: PLACE_ZONE }).format(time);

/** A day no weekly seed data touches. */
export const dayAhead = (days: number) =>
  placeDate(Date.now() + days * 86_400_000);

/** Tables open daily 10:00-14:00 in one-hour slots. */
export async function addTables(
  placeId: string,
  count: number,
  bookingEnabled = false,
) {
  await prisma.place.update({
    where: { id: placeId },
    data: {
      timezone: PLACE_ZONE,
      booking_enabled: bookingEnabled,
      booking_hours: {
        create: {
          days_of_week: [1, 2, 3, 4, 5, 6, 7],
          opens_at: new Date("1970-01-01T10:00Z"),
          closes_at: new Date("1970-01-01T14:00Z"),
          slot_minutes: 60,
        },
      },
    },
  });
  return await prisma.resource.createManyAndReturn({
    data: Array.from({ length: count }, (_, i) => ({
      place_id: placeId,
      name: `Стол ${i + 1}`,
      sort_order: i + 1,
    })),
  });
}
