import { formatEventWhen } from "@budu/api-client/announcement";
import { getTranslations } from "@/lib/locale";
import { prisma } from "@/lib/prisma";
import { sendToEventChannels } from "./channels";
import { messagePlayer } from "./player";

/**
 * Tell the event's channels and everyone signed up or waiting that it starts
 * at another time. Quiet while nobody has signed up or seen an announcement.
 */
export async function notifyEventMoved(opts: {
  req: Request;
  eventId: string;
  from: Date;
  to: Date;
  /** Players who have just been told the new time in another message. */
  skipUserIds: string[];
}): Promise<void> {
  const { req, eventId, from, to } = opts;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      title: true,
      announcements: true,
      place: { select: { name: true, timezone: true } },
      regs: { select: { user_id: true }, orderBy: { created_at: "asc" } },
    },
  });
  const announced =
    Array.isArray(event?.announcements) && event.announcements.length > 0;
  if (!event || (event.regs.length === 0 && !announced)) {
    return;
  }

  const t = await getTranslations(req, "notifications");
  await sendToEventChannels(
    eventId,
    t("moved", {
      event: event.title,
      place: event.place.name,
      from: formatEventWhen(from, event.place.timezone),
      to: formatEventWhen(to, event.place.timezone),
    }),
  );
  for (const { user_id: userId } of event.regs) {
    if (!opts.skipUserIds.includes(userId)) {
      await messagePlayer({
        req,
        eventId,
        userId,
        text: ({ t, event, place, when }) =>
          t("moved_dm", { event, place, from: when(from), to: when(to) }),
      });
    }
  }
}
