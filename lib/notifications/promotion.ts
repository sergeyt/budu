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

/**
 * Tell a player privately that they moved up from the waitlist. Never throws:
 * their place is already saved whether or not the message arrives.
 */
export async function notifyPromoted(opts: {
  req: Request;
  eventId: string;
  userId: string;
}): Promise<void> {
  if (!isTelegramConfigured()) {
    return;
  }
  const { eventId, userId } = opts;
  try {
    const [user, event] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { telegramUserId: true, locale: true },
      }),
      prisma.event.findUnique({
        where: { id: eventId },
        include: { place: true },
      }),
    ]);
    if (!user?.telegramUserId || !event) {
      return;
    }

    const locale = toLocale(user.locale);
    const t = await getTranslations(opts.req, "notifications", locale);
    const base = process.env.AUTH_URL?.replace(/\/+$/, "");
    await sendTelegramMessage({
      chatId: user.telegramUserId.toString(),
      text: t("promoted_dm", {
        event: event.title,
        place: event.place.name,
        when: formatEventWhen(event.startAt, event.place.timezone, locale),
      }),
      // Telegram rejects the whole message if a Mini App URL is not HTTPS.
      inlineKeyboard: base?.startsWith("https://")
        ? [
            [
              {
                text: t("promoted_dm_button"),
                web_app: { url: `${base}/tg/events/${eventId}` },
              },
            ],
          ]
        : undefined,
    });
  } catch (err) {
    // 403: they never started the bot, or blocked it. Nothing we can fix.
    if (err instanceof TelegramApiError && err.error_code === 403) {
      log.info("promotion message not deliverable", { eventId, userId });
      return;
    }
    log.error("promotion message failed", err, { eventId, userId });
  }
}
