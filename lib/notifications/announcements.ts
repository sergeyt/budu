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
      keyboard: async (ref) => ref.reply_markup ?? null,
      edit: (ref, html, replyMarkup) =>
        editTelegramMessage({
          chatId: ref.chat_id,
          messageId: ref.message_id,
          html,
          replyMarkup,
        }),
      save: (ref) => upsertAnnouncement(eventId, ref),
      onError: (ref, err) =>
        log.error("announcement edit failed", err, {
          event_id: eventId,
          chat_id: ref.chat_id,
          message_id: ref.message_id,
        }),
    });
  } catch (err) {
    log.error("refreshAnnouncements failed", err, { event_id: eventId });
  }
}
