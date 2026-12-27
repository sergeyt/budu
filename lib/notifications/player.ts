import { formatEventWhen } from "@budu/api-client/announcement";
import { getTranslations } from "@/lib/locale";
import { toLocale } from "@/i18n/routing";
import { log } from "@/lib/log";
import { prisma } from "@/lib/prisma";
import {
  isTelegramConfigured,
  sendTelegramMessage,
  TelegramApiError,
} from "./transports/telegram";

type Message = {
  event: string;
  place: string;
  /** Formats a time for this player, in the venue's zone. */
  when: (at: Date) => string;
  start_at: Date;
  t: Awaited<ReturnType<typeof getTranslations>>;
};

/**
 * Send one player a private message about an event. Never throws: the change
 * is already saved whether or not the message arrives.
 */
export async function messagePlayer(opts: {
  req: Request;
  eventId: string;
  userId: string;
  text: (message: Message) => string;
}): Promise<void> {
  if (!isTelegramConfigured()) {
    return;
  }
  const { eventId, userId } = opts;
  try {
    const [user, event] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { telegram_user_id: true, locale: true },
      }),
      prisma.event.findUnique({
        where: { id: eventId },
        include: { place: true },
      }),
    ]);
    if (!user?.telegram_user_id || !event) {
      return;
    }

    const locale = toLocale(user.locale);
    const t = await getTranslations(opts.req, "notifications", locale);
    const base = process.env.AUTH_URL?.replace(/\/+$/, "");
    await sendTelegramMessage({
      chatId: user.telegram_user_id.toString(),
      text: opts.text({
        event: event.title,
        place: event.place.name,
        when: (at) => formatEventWhen(at, event.place.timezone, locale),
        start_at: event.start_at,
        t,
      }),
      // Telegram rejects the whole message if a Mini App URL is not HTTPS.
      inlineKeyboard: base?.startsWith("https://")
        ? [
            [
              {
                text: t("event_button"),
                web_app: { url: `${base}/tg/events/${eventId}` },
              },
            ],
          ]
        : undefined,
    });
  } catch (err) {
    // 403: they never started the bot, or blocked it. Nothing we can fix.
    if (err instanceof TelegramApiError && err.error_code === 403) {
      log.info("player message not deliverable", {
        event_id: eventId,
        user_id: userId,
      });
      return;
    }
    log.error("player message failed", err, {
      event_id: eventId,
      user_id: userId,
    });
  }
}
