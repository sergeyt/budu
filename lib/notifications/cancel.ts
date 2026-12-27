import { formatEventWhen } from "@budu/api-client/announcement";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/locale";
import { log } from "@/lib/log";
import { sendToEventChannels } from "./channels";

/** Notify place channels that an event was cancelled (fire-and-forget safe). */
export async function notifyEventCancelled(opts: {
  req: Request;
  eventId: string;
  reason: string;
}) {
  const event = await prisma.event.findUnique({
    where: { id: opts.eventId },
    include: { place: true },
  });
  if (!event) {
    log.warn("notifyEventCancelled: event not found", {
      eventId: opts.eventId,
    });
    return;
  }

  const t = await getTranslations(opts.req, "notifications");
  const when = formatEventWhen(event.startAt, event.place.timezone);
  const text = [
    t("cancelled_header", {
      place: event.place.name,
      event: event.title,
      when,
    }),
    t("cancelled_reason", { reason: opts.reason }),
  ].join("\n");

  await sendToEventChannels(event.id, text);
}
