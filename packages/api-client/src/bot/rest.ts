import type { ApiClient } from "../client";
import { parseEvent } from "../types/bot";
import type {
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
      attrs: { username?: string; firstName?: string },
    ) {
      return client.fetch<BotUser>(`${PREFIX}/users/telegram`, {
        method: "POST",
        body: {
          telegramUserId,
          username: attrs.username,
          firstName: attrs.firstName,
        },
      });
    },

    linkAccount(
      telegramUserId: number,
      code: string,
      attrs: { username?: string; firstName?: string } = {},
    ) {
      return client.fetch<BotUser>(`${PREFIX}/users/link`, {
        method: "POST",
        body: {
          telegramUserId,
          code,
          username: attrs.username,
          firstName: attrs.firstName,
        },
      });
    },

    /** Mint a short-lived web magic-login URL for this Telegram user. */
    mintWebLogin(
      telegramUserId: number,
      attrs: { username?: string; firstName?: string; eventId?: string } = {},
    ) {
      return client.fetch<{ url: string }>(`${PREFIX}/users/web-login`, {
        method: "POST",
        body: {
          telegramUserId,
          username: attrs.username,
          firstName: attrs.firstName,
          eventId: attrs.eventId,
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
        { method: "POST", body: { userId } },
      );
    },

    cancel(eventId: string, userId: string) {
      return client.fetch<CancelOutcome>(
        `${PREFIX}/events/${eventId}/register`,
        { method: "DELETE", body: { userId } },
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
        { method: "POST", body: { telegramUserId, ...body } },
      );
    },

    async getPlace(
      placeId: string,
      telegramUserId: number,
    ): Promise<AdminPlace> {
      const dto = await client.fetch<
        Omit<AdminPlace, "events"> & {
          events: Array<Omit<EventRow, "startAt"> & { startAt: string }>;
        }
      >(`${PREFIX}/places/${placeId}/admin?telegramUserId=${telegramUserId}`);
      return { ...dto, events: dto.events.map(parseEvent) };
    },

    /** Token for a single-use `start=adm_<token>` link. */
    createInvite(placeId: string, telegramUserId: number) {
      return client.fetch<{ token: string }>(
        `${PREFIX}/places/${placeId}/admin-invite`,
        { method: "POST", body: { telegramUserId } },
      );
    },

    acceptInvite(
      token: string,
      telegramUserId: number,
      attrs: { username?: string; firstName?: string },
    ) {
      return client.fetch<{ placeName: string; alreadyAdmin: boolean }>(
        `${PREFIX}/admin-invites/accept`,
        { method: "POST", body: { token, telegramUserId, ...attrs } },
      );
    },

    /** Code for `/link`; super-admins only. */
    mintLinkCode(placeId: string, telegramUserId: number) {
      return client.fetch<{ code: string }>(
        `${PREFIX}/places/${placeId}/link-code`,
        { method: "POST", body: { telegramUserId } },
      );
    },

    setCapacity(
      eventId: string,
      telegramUserId: number,
      capacity: number | null,
    ) {
      return client.fetch<{ ok: true }>(`${PREFIX}/events/${eventId}/admin`, {
        method: "PATCH",
        body: { telegramUserId, capacity },
      });
    },

    cancelEvent(eventId: string, telegramUserId: number, reason: string) {
      return client.fetch<{ ok: true }>(`${PREFIX}/events/${eventId}/admin`, {
        method: "DELETE",
        body: { telegramUserId, reason },
      });
    },

    setTemplateEnabled(
      templateId: string,
      telegramUserId: number,
      enabled: boolean,
    ) {
      return client.fetch<{ ok: true }>(`${PREFIX}/templates/${templateId}`, {
        method: "PATCH",
        body: { telegramUserId, enabled },
      });
    },
  };
}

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
