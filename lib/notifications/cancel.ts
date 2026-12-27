import { formatEventWhen } from "@budu/api-client/announcement";
import { prisma } from "@/lib/prisma";
import { getTranslations } from "@/lib/locale";
import { log } from "@/lib/log";
import { sendToEventChannels } from "./channels";
import { messagePlayer } from "./player";

/** Tell the event's channels and everyone signed up or waiting. */
export async function notifyEventCancelled(opts: {
  req: Request;
  eventId: string;
  reason: string;
}) {
  const event = await prisma.event.findUnique({
    where: { id: opts.eventId },
    include: {
      place: true,
      regs: { select: { user_id: true }, orderBy: { created_at: "asc" } },
    },
  });
  if (!event) {
    log.warn("notifyEventCancelled: event not found", {
      event_id: opts.eventId,
    });
    return;
  }

  const t = await getTranslations(opts.req, "notifications");
  const when = formatEventWhen(event.start_at, event.place.timezone);
  const text = [
    t("cancelled_header", {
      place: event.place.name,
      event: event.title,
      when,
    }),
    t("cancelled_reason", { reason: opts.reason }),
  ].join("\n");

  await sendToEventChannels(event.id, text);
  for (const { user_id: userId } of event.regs) {
    await messagePlayer({
      req: opts.req,
      eventId: event.id,
      userId,
      text: ({ t, event, place, when, start_at: startAt }) =>
        t("cancelled_dm", {
          event,
          place,
          when: when(startAt),
          reason: opts.reason,
        }),
    });
  }
}
