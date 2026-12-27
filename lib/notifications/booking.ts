import { formatEventWhen } from "@budu/api-client/announcement";
import { prisma } from "@/lib/prisma";
import { sendToPlayer } from "./player";

/** Tell the player that staff cancelled their booking. */
export async function notifyBookingCancelled(opts: {
  req: Request;
  bookingId: string;
  userId: string;
}): Promise<void> {
  const { req, bookingId, userId } = opts;
  await sendToPlayer({
    req,
    userId,
    message: async ({ t, locale }) => {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: { resource: { include: { place: true } } },
      });
      if (!booking) {
        return null;
      }
      const { name, place } = booking.resource;
      const text = t("booking_cancelled_dm", {
        place: place.name,
        resource: name,
        when: formatEventWhen(booking.start_at, place.timezone, locale),
      });
      const reason = booking.cancel_reason;
      return {
        text: reason ? `${text}\n\n${t("cancelled_reason", { reason })}` : text,
      };
    },
    logFields: { booking_id: bookingId },
  });
}
