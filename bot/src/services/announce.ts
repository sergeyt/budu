import type { Bot } from "grammy";
import type { BotContext } from "@/context.ts";
import type { InlineKeyboardButton, InlineKeyboardMarkup } from "grammy/types";
import {
  announcementSignature,
  escapeHtml,
  formatEventWhen,
  isPhotoRejected,
  performAnnouncementUpdate,
  renderAnnouncement,
  renderParticipantList,
  syncAnnouncements,
} from "@budu/api-client/announcement";
import { encodeCallbackData } from "@/services/callbackData.ts";
import { loadConfig, webAppBaseUrl } from "@/config.ts";
import { type Locale, t } from "@/i18n.ts";
import { type AnnouncementRef, api, type EventRow } from "@/api/client.ts";

/** Coalesces bursts of taps to stay under Telegram's flood limit. */
const EDIT_DEBOUNCE_MS = 5_000;

const pendingRefreshes = new Map<string, ReturnType<typeof setTimeout>>();

/** `t.me/<bot>?start=more_<eventId>` opens an event's extra actions. */
export const MORE_PREFIX = "more_";

export type KeyboardTarget = { chat_id: number | string; botUsername: string };

/**
 * Telegram accepts `web_app` buttons only in private chats (positive ids) and
 * rejects the whole message elsewhere. Groups and channels get a Mini App
 * link when one is configured, otherwise a button that sends the list by DM.
 */
async function buildListButton(
  eventId: string,
  { chat_id: chatId, botUsername }: KeyboardTarget,
  locale: Locale,
): Promise<InlineKeyboardButton> {
  const text = t(locale, "keyboard.list");
  if (Number(chatId) > 0) {
    return {
      text,
      web_app: { url: `${webAppBaseUrl()}/tg/events/${eventId}` },
    };
  }
  const app = loadConfig().MINI_APP_SHORT_NAME;
  if (app) {
    return {
      text,
      url: `https://t.me/${botUsername}/${app}?startapp=${eventId}`,
    };
  }
  return { text, callback_data: await encodeCallbackData("list", eventId) };
}

export async function buildKeyboard(
  eventId: string,
  target: KeyboardTarget,
  locale: Locale = "ru",
): Promise<InlineKeyboardMarkup> {
  const [reg, wai, can, list] = await Promise.all([
    encodeCallbackData("reg", eventId),
    encodeCallbackData("wai", eventId),
    encodeCallbackData("can", eventId),
    buildListButton(eventId, target, locale),
  ]);
  return {
    inline_keyboard: [
      [
        { text: t(locale, "keyboard.register"), callback_data: reg },
        { text: t(locale, "keyboard.waitlist"), callback_data: wai },
      ],
      [
        { text: t(locale, "keyboard.cancel"), callback_data: can },
        list,
        // A keyboard is the same for everyone, so the extras are in the DM.
        {
          text: t(locale, "keyboard.more"),
          url:
            `https://t.me/${target.botUsername}?start=${MORE_PREFIX}${eventId}`,
        },
      ],
    ],
  };
}

export type AnnouncePayload = {
  text: string;
  /** Shorter form of `text`, to go under the photo. */
  caption: string;
  reply_markup: InlineKeyboardMarkup | undefined;
  signature: string;
  /** Photo to attach. Absent when the event has no banner. */
  photo?: string;
  banner_key: string | null;
};

export async function buildAnnouncement(
  event: EventRow,
  target: KeyboardTarget,
): Promise<AnnouncePayload> {
  const participants = await api.events.listParticipants(event.id);
  const photo = event.banner?.value;
  return {
    text: renderAnnouncement({ ...event, banner: null }, participants),
    caption: renderAnnouncement(event, participants),
    photo,
    banner_key: photo ? event.banner?.id ?? null : null,
    reply_markup: event.status === "CANCELLED"
      ? undefined
      : await buildKeyboard(event.id, target),
    signature: announcementSignature(event, participants),
  };
}

export async function postAnnouncement(
  bot: Bot<BotContext>,
  event: EventRow,
  chatId: number | string,
): Promise<AnnouncementRef> {
  const payload = await buildAnnouncement(event, {
    chat_id: chatId,
    botUsername: bot.botInfo.username!,
  });
  const sendText = () =>
    bot.api.sendMessage(chatId, payload.text, {
      parse_mode: "HTML",
      reply_markup: payload.reply_markup,
      link_preview_options: { is_disabled: true },
    });
  let media: "text" | "photo" = "text";
  let sent: { message_id: number };
  if (payload.photo) {
    try {
      sent = await bot.api.sendPhoto(chatId, payload.photo, {
        caption: payload.caption,
        parse_mode: "HTML",
        reply_markup: payload.reply_markup,
      });
      media = "photo";
    } catch (err) {
      if (!isPhotoRejected(err)) {
        throw err;
      }
      console.warn("[announce] banner rejected, posting text", {
        event_id: event.id,
        chat_id: chatId,
      });
      sent = await sendText();
    }
  } else {
    sent = await sendText();
  }
  const ref: AnnouncementRef = {
    chat_id: String(chatId),
    message_id: sent.message_id,
    last_rendered_at: new Date().toISOString(),
    last_signature: payload.signature,
    media,
    banner_key: payload.banner_key,
    reply_markup: payload.reply_markup && { ...payload.reply_markup },
  };
  await api.announcements.upsert(event.id, ref);
  return ref;
}

/**
 * Coalesce rapid registration taps into one trailing edit ≥5s after the
 * last change.
 */
export function scheduleAnnouncementRefresh(
  bot: Bot<BotContext>,
  eventId: string,
): void {
  const existing = pendingRefreshes.get(eventId);
  if (existing) {
    clearTimeout(existing);
  }
  pendingRefreshes.set(
    eventId,
    setTimeout(() => {
      pendingRefreshes.delete(eventId);
      void refreshAnnouncements(bot, eventId).catch((err) => {
        console.error("[announce] scheduled refresh failed", err);
      });
    }, EDIT_DEBOUNCE_MS),
  );
}

export async function refreshAnnouncements(
  bot: Bot<BotContext>,
  eventId: string,
): Promise<void> {
  await syncAnnouncements({
    listRefs: () => api.announcements.list(eventId),
    load: async () => {
      const event = await api.events.findById(eventId);
      return event && {
        event,
        participants: await api.events.listParticipants(eventId),
      };
    },
    keyboard: async (ref) => ({
      ...await buildKeyboard(eventId, {
        chat_id: ref.chat_id,
        botUsername: bot.botInfo.username!,
      }),
    }),
    apply: (ref, desired) =>
      performAnnouncementUpdate({
        ref,
        banner: desired.banner,
        editText: () =>
          bot.api.editMessageText(ref.chat_id, ref.message_id, desired.text, {
            parse_mode: "HTML",
            reply_markup: desired.replyMarkup as
              | InlineKeyboardMarkup
              | undefined,
            link_preview_options: { is_disabled: true },
          }),
        editCaption: () =>
          bot.api.editMessageCaption(ref.chat_id, ref.message_id, {
            caption: desired.caption,
            parse_mode: "HTML",
            reply_markup: desired.replyMarkup as
              | InlineKeyboardMarkup
              | undefined,
          }),
        editMedia: () =>
          bot.api.editMessageMedia(
            ref.chat_id,
            ref.message_id,
            {
              type: "photo",
              media: desired.banner?.value ?? "",
              caption: desired.caption,
              parse_mode: "HTML",
            },
            {
              reply_markup: desired.replyMarkup as
                | InlineKeyboardMarkup
                | undefined,
            },
          ),
        send: async (banner) => {
          if (banner) {
            const sent = await bot.api.sendPhoto(
              ref.chat_id,
              banner.value,
              {
                caption: desired.caption,
                parse_mode: "HTML",
                reply_markup: desired.replyMarkup as
                  | InlineKeyboardMarkup
                  | undefined,
              },
            );
            return { message_id: sent.message_id };
          }
          const sent = await bot.api.sendMessage(ref.chat_id, desired.text, {
            parse_mode: "HTML",
            reply_markup: desired.replyMarkup as
              | InlineKeyboardMarkup
              | undefined,
            link_preview_options: { is_disabled: true },
          });
          return { message_id: sent.message_id };
        },
        deleteMessage: () => bot.api.deleteMessage(ref.chat_id, ref.message_id),
        onDeleteError: (err) =>
          console.error("[announce] delete failed", {
            event_id: eventId,
            chat_id: ref.chat_id,
            message_id: ref.message_id,
            err: err instanceof Error ? err.message : String(err),
          }),
      }),
    save: (ref) => api.announcements.upsert(eventId, ref),
    onError: (ref, err) =>
      console.error("[announce] edit failed", {
        event_id: eventId,
        chat_id: ref.chat_id,
        message_id: ref.message_id,
        err: err instanceof Error ? err.message : String(err),
      }),
  });
}

/** Full participant list for the "Список" button (no truncation). */
export async function buildFullListMessage(
  eventId: string,
  locale: Locale,
): Promise<string> {
  const event = await api.events.findById(eventId);
  if (!event) {
    return t(locale, "registration.event_not_found");
  }
  const participants = await api.events.listParticipants(eventId);
  const lines = [
    `🏓 <b>${escapeHtml(event.title)}</b>`,
    `🗓 ${formatEventWhen(event.start_at, event.place_timezone)}`,
    "",
    renderParticipantList(participants, { limit: 500 }),
  ];
  return lines.join("\n");
}
