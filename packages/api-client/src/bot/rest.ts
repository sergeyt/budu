import type { ApiClient } from "../client";
import { parseEvent } from "../types/bot";
import type {
  AdminBookings,
  AdminPlace,
  AnnouncementRef,
  BotPlace,
  BotUser,
  CancelOutcome,
  CreateTemplateBody,
  MaterializeResult,
  EventRow,
  RegisterOutcome,
  TelegramChannel,
  TemplateRow,
} from "../types/bot";

const PREFIX = "/api/internal/bot";

export function createBotUsersApi(client: ApiClient) {
  return {
    findOrCreateTelegram(
      telegramUserId: number,
      attrs: { username?: string; first_name?: string },
    ) {
      return client.fetch<BotUser>(`${PREFIX}/users/telegram`, {
        method: "POST",
        body: {
          telegram_user_id: telegramUserId,
          username: attrs.username,
          first_name: attrs.first_name,
        },
      });
    },

    linkAccount(
      telegramUserId: number,
      code: string,
      attrs: { username?: string; first_name?: string } = {},
    ) {
      return client.fetch<BotUser>(`${PREFIX}/users/link`, {
        method: "POST",
        body: {
          telegram_user_id: telegramUserId,
          code,
          username: attrs.username,
          first_name: attrs.first_name,
        },
      });
    },

    /** Mint a short-lived web magic-login URL for this Telegram user. */
    mintWebLogin(
      telegramUserId: number,
      attrs: { username?: string; first_name?: string; event_id?: string } = {},
    ) {
      return client.fetch<{ url: string }>(`${PREFIX}/users/web-login`, {
        method: "POST",
        body: {
          telegram_user_id: telegramUserId,
          username: attrs.username,
          first_name: attrs.first_name,
          event_id: attrs.event_id,
        },
      });
    },
  };
}

export function createBotAnnouncementsApi(client: ApiClient) {
  return {
    list(eventId: string) {
      return client.fetch<AnnouncementRef[]>(
        `${PREFIX}/events/${eventId}/announcements`,
      );
    },

    upsert(eventId: string, ref: AnnouncementRef) {
      return client.fetch<void>(`${PREFIX}/events/${eventId}/announcements`, {
        method: "PUT",
        body: ref,
      });
    },

    register(eventId: string, userId: string) {
      return client.fetch<RegisterOutcome>(
        `${PREFIX}/events/${eventId}/register`,
        { method: "POST", body: { user_id: userId } },
      );
    },

    cancel(eventId: string, userId: string) {
      return client.fetch<CancelOutcome>(
        `${PREFIX}/events/${eventId}/register`,
        { method: "DELETE", body: { user_id: userId } },
      );
    },
  };
}

export function createBotTemplatesApi(client: ApiClient) {
  return {
    listActive() {
      return client.fetch<TemplateRow[]>(`${PREFIX}/templates/active`);
    },

    listByChat(chatId: number) {
      return client.fetch<TemplateRow[]>(
        `${PREFIX}/templates/by-chat/${chatId}`,
      );
    },
  };
}

export function createBotAdminApi(client: ApiClient) {
  return {
    listPlaces(telegramUserId: number) {
      return client.fetch<BotPlace[]>(
        `${PREFIX}/users/${telegramUserId}/admin-places`,
      );
    },

    createTemplate(
      placeId: string,
      telegramUserId: number,
      body: CreateTemplateBody,
    ) {
      return client.fetch<{ id: string; title: string }>(
        `${PREFIX}/places/${placeId}/templates`,
        { method: "POST", body: { telegram_user_id: telegramUserId, ...body } },
      );
    },

    async getPlace(
      placeId: string,
      telegramUserId: number,
    ): Promise<AdminPlace> {
      const dto = await client.fetch<
        Omit<AdminPlace, "events"> & {
          events: Array<Omit<EventRow, "start_at"> & { start_at: string }>;
        }
      >(`${PREFIX}/places/${placeId}/admin?telegram_user_id=${telegramUserId}`);
      return { ...dto, events: dto.events.map(parseEvent) };
    },

    todayBookings(placeId: string, telegramUserId: number) {
      return client.fetch<AdminBookings>(
        `${PREFIX}/places/${placeId}/bookings?telegram_user_id=${telegramUserId}`,
      );
    },

    setBookingEnabled(
      placeId: string,
      telegramUserId: number,
      enabled: boolean,
    ) {
      return client.fetch<{ ok: true }>(
        `${PREFIX}/places/${placeId}/bookings`,
        {
          method: "PATCH",
          body: { telegram_user_id: telegramUserId, booking_enabled: enabled },
        },
      );
    },

    /** Token for a single-use `start=adm_<token>` link. */
    createInvite(placeId: string, telegramUserId: number) {
      return client.fetch<{ token: string }>(
        `${PREFIX}/places/${placeId}/admin-invite`,
        { method: "POST", body: { telegram_user_id: telegramUserId } },
      );
    },

    acceptInvite(
      token: string,
      telegramUserId: number,
      attrs: { username?: string; first_name?: string },
    ) {
      return client.fetch<{ place_name: string; already_admin: boolean }>(
        `${PREFIX}/admin-invites/accept`,
        {
          method: "POST",
          body: { token, telegram_user_id: telegramUserId, ...attrs },
        },
      );
    },

    /** Code for `/link`; super-admins only. */
    mintLinkCode(placeId: string, telegramUserId: number) {
      return client.fetch<{ code: string }>(
        `${PREFIX}/places/${placeId}/link-code`,
        { method: "POST", body: { telegram_user_id: telegramUserId } },
      );
    },

    setCapacity(
      eventId: string,
      telegramUserId: number,
      capacity: number | null,
    ) {
      return client.fetch<{ ok: true }>(`${PREFIX}/events/${eventId}/admin`, {
        method: "PATCH",
        body: { telegram_user_id: telegramUserId, capacity },
      });
    },

    cancelEvent(eventId: string, telegramUserId: number, reason: string) {
      return client.fetch<{ ok: true }>(`${PREFIX}/events/${eventId}/admin`, {
        method: "DELETE",
        body: { telegram_user_id: telegramUserId, reason },
      });
    },

    setTemplateEnabled(
      templateId: string,
      telegramUserId: number,
      enabled: boolean,
    ) {
      return client.fetch<{ ok: true }>(`${PREFIX}/templates/${templateId}`, {
        method: "PATCH",
        body: { telegram_user_id: telegramUserId, enabled },
      });
    },

    listBanners(placeId: string, telegramUserId: number) {
      return client.fetch<BotBanner[]>(
        `${PREFIX}/places/${placeId}/banners?telegram_user_id=${telegramUserId}`,
      );
    },

    setEventBanner(
      eventId: string,
      telegramUserId: number,
      banner: BotBannerChoice,
    ) {
      return client.fetch<{ ok: true; place_id: string }>(
        `${PREFIX}/events/${eventId}/admin`,
        {
          method: "PATCH",
          body: { telegram_user_id: telegramUserId, banner },
        },
      );
    },

    setTemplateBanner(
      templateId: string,
      telegramUserId: number,
      banner: BotBannerChoice,
    ) {
      return client.fetch<{ ok: true; place_id: string }>(
        `${PREFIX}/templates/${templateId}`,
        {
          method: "PATCH",
          body: { telegram_user_id: telegramUserId, banner },
        },
      );
    },
  };
}

export type BotBanner = {
  id: string;
  kind: "URL" | "TELEGRAM";
  url: string | null;
  created_at?: string;
};

export type BotBannerChoice =
  | null
  | { id: string }
  | { url: string }
  | { file_id: string; file_unique_id: string };

export function createBotMaterializeApi(client: ApiClient) {
  return {
    upcoming(now: Date = new Date()) {
      return client.fetch<MaterializeResult>(`${PREFIX}/cron/materialize`, {
        method: "POST",
        body: { now: now.toISOString() },
      });
    },
  };
}

export function createBotChannelsApi(client: ApiClient) {
  return {
    listTelegramForEvent(eventId: string) {
      return client.fetch<TelegramChannel[]>(
        `${PREFIX}/events/${eventId}/telegram-channels`,
      );
    },
  };
}
