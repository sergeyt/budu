import { syncAnnouncements } from "@budu/api-client/announcement";
import { parseEvent, parseParticipant } from "@budu/api-client/bot";
import { findEventById, listParticipants } from "@/lib/bot/events";
import { getAnnouncements, upsertAnnouncement } from "@/lib/bot/registrations";
import { log } from "@/lib/log";
import {
  editTelegramMessage,
  isTelegramConfigured,
} from "./transports/telegram";

/**
 * Bring the bot's posted announcements in line with a change made on the web.
 * Never throws: a Telegram failure must not affect the change itself.
 */
export async function refreshAnnouncements(eventId: string): Promise<void> {
  if (!isTelegramConfigured()) {
    return;
  }
  try {
    await syncAnnouncements({
      listRefs: () => getAnnouncements(eventId),
      load: async () => {
        const event = await findEventById(eventId);
        if (!event) {
          return null;
        }
        const participants = await listParticipants(eventId);
        return {
          event: parseEvent(event),
          participants: participants.map(parseParticipant),
        };
      },
      keyboard: async (ref) => ref.replyMarkup ?? null,
      edit: (ref, html, replyMarkup) =>
        editTelegramMessage({
          chatId: ref.chatId,
          messageId: ref.messageId,
          html,
          replyMarkup,
        }),
      save: (ref) => upsertAnnouncement(eventId, ref),
      onError: (ref, err) =>
        log.error("announcement edit failed", err, {
          eventId,
          chatId: ref.chatId,
          messageId: ref.messageId,
        }),
    });
  } catch (err) {
    log.error("refreshAnnouncements failed", err, { eventId });
  }
}
