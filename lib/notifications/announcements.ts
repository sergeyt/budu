import {
  performAnnouncementUpdate,
  syncAnnouncements,
} from "@budu/api-client/announcement";
import { parseEvent, parseParticipant } from "@budu/api-client/bot";
import { findEventById, listParticipants } from "@/lib/bot/events";
import { getAnnouncements, upsertAnnouncement } from "@/lib/bot/registrations";
import { log } from "@/lib/log";
import {
  deleteTelegramMessage,
  editTelegramCaption,
  editTelegramMessage,
  editTelegramPhoto,
  isTelegramConfigured,
  sendTelegramHtml,
  sendTelegramPhoto,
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
      apply: (ref, desired) =>
        performAnnouncementUpdate({
          ref,
          banner: desired.banner,
          editText: () =>
            editTelegramMessage({
              chatId: ref.chat_id,
              messageId: ref.message_id,
              html: desired.text,
              replyMarkup: desired.replyMarkup,
            }),
          editCaption: () =>
            editTelegramCaption({
              chatId: ref.chat_id,
              messageId: ref.message_id,
              caption: desired.text,
              replyMarkup: desired.replyMarkup,
            }),
          editMedia: () =>
            editTelegramPhoto({
              chatId: ref.chat_id,
              messageId: ref.message_id,
              photo: desired.banner?.value ?? "",
              caption: desired.text,
              replyMarkup: desired.replyMarkup,
            }),
          send: async () => {
            if (desired.banner) {
              return await sendTelegramPhoto({
                chatId: ref.chat_id,
                photo: desired.banner.value,
                caption: desired.text,
                replyMarkup: desired.replyMarkup,
              });
            }
            return await sendTelegramHtml({
              chatId: ref.chat_id,
              html: desired.text,
              replyMarkup: desired.replyMarkup,
            });
          },
          deleteMessage: () =>
            deleteTelegramMessage({
              chatId: ref.chat_id,
              messageId: ref.message_id,
            }),
          onDeleteError: (err) =>
            log.error("announcement delete failed", err, {
              event_id: eventId,
              chat_id: ref.chat_id,
              message_id: ref.message_id,
            }),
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
