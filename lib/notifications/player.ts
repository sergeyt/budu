import { formatEventWhen } from "@budu/api-client/announcement";
import { getTranslations } from "@/lib/locale";
import { type Locale, toLocale } from "@/i18n/routing";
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

type Translate = Awaited<ReturnType<typeof getTranslations>>;
type Content = Pick<
  Parameters<typeof sendTelegramMessage>[0],
  "text" | "inlineKeyboard"
>;

/**
 * Send one player a private message. Never throws: the change is already
 * saved whether or not the message arrives. `message` returns null when there
 * is nothing to say.
 */
export async function sendToPlayer(opts: {
  req: Request;
  userId: string;
  message: (to: { t: Translate; locale: Locale }) => Promise<Content | null>;
  logFields: Record<string, string>;
}): Promise<void> {
  if (!isTelegramConfigured()) {
    return;
  }
  const fields = { ...opts.logFields, user_id: opts.userId };
  try {
    const user = await prisma.user.findUnique({
      where: { id: opts.userId },
      select: { telegram_user_id: true, locale: true },
    });
    if (!user?.telegram_user_id) {
      return;
    }
    const locale = toLocale(user.locale);
    const t = await getTranslations(opts.req, "notifications", locale);
    const content = await opts.message({ t, locale });
    if (content) {
      await sendTelegramMessage({
        chatId: user.telegram_user_id.toString(),
        ...content,
      });
    }
  } catch (err) {
    // 403: they never started the bot, or blocked it. Nothing we can fix.
    if (err instanceof TelegramApiError && err.error_code === 403) {
      log.info("player message not deliverable", fields);
      return;
    }
    log.error("player message failed", err, fields);
  }
}

/** Send one player a private message about an event. */
export async function messagePlayer(opts: {
  req: Request;
  eventId: string;
  userId: string;
  text: (message: Message) => string;
}): Promise<void> {
  const { req, eventId, userId } = opts;
  await sendToPlayer({
    req,
    userId,
    message: async ({ t, locale }) => {
      const event = await prisma.event.findUnique({
        where: { id: eventId },
        include: { place: true },
      });
      if (!event) {
        return null;
      }
      const base = process.env.AUTH_URL?.replace(/\/+$/, "");
      return {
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
      };
    },
    logFields: { event_id: eventId },
  });
}
