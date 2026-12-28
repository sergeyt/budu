import { ApiError, type ApiClient } from "../client";
import type { BotPlace } from "../types/bot";

const PREFIX = "/api/internal/bot";

export function createBotPlacesApi(client: ApiClient) {
  return {
    async findById(id: string): Promise<BotPlace | null> {
      try {
        return await client.fetch<BotPlace>(`${PREFIX}/places/${id}`);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          return null;
        }
        throw err;
      }
    },

    linkTelegram(
      placeId: string,
      chatId: number,
      label: string | null,
      extra: { username?: string; telegram_user_id?: number } = {},
    ) {
      return client.fetch<void>(`${PREFIX}/places/${placeId}/telegram`, {
        method: "POST",
        body: { chat_id: chatId, label, ...extra },
      });
    },

    async unlinkTelegram(placeId: string, chatId: number): Promise<boolean> {
      const out = await client.fetch<{ ok: true; removed: boolean }>(
        `${PREFIX}/places/${placeId}/telegram`,
        { method: "DELETE", body: { chat_id: chatId } },
      );
      return out.removed;
    },

    listByChat(chatId: number) {
      return client.fetch<BotPlace[]>(`${PREFIX}/places/by-chat/${chatId}`);
    },

    mintCalendarLink(placeId: string, baseUrl?: string) {
      return client.fetch<{ url: string }>(
        `${PREFIX}/places/${placeId}/calendar-link`,
        { method: "POST", body: baseUrl ? { base_url: baseUrl } : {} },
      );
    },
  };
}

export type BotPlacesApi = ReturnType<typeof createBotPlacesApi>;
