import { assertEquals, assertStringIncludes } from "jsr:@std/assert@^1.0.0";
import type { Bot } from "grammy";
import type { BotContext } from "@/context.ts";
import type { EventRow } from "@/api/client.ts";

Deno.env.set("TELEGRAM_BOT_TOKEN", "123:test-token");
Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret-0123456789");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-0123456789");
Deno.env.set("API_BASE_URL", "http://web.test");
const { postAnnouncement } = await import("@/services/announce.ts");

Deno.test("a rejected banner is announced with the full text", async () => {
  const description = "d".repeat(1000);
  const event: EventRow = {
    id: "ev_1",
    title: "t".repeat(100),
    description,
    start_at: new Date("2099-01-06T16:00:00Z"),
    duration_minutes: 60,
    capacity: 10,
    reserve_capacity: 0,
    status: "SCHEDULED",
    place_id: "p1",
    place_name: "Club",
    place_timezone: "Europe/Moscow",
    banner: {
      id: "ban_1",
      kind: "URL",
      url: "https://cdn.example/a.jpg",
      value: "https://cdn.example/a.jpg",
    },
  };
  let posted = "";
  const bot = {
    botInfo: { username: "b_bot" },
    api: {
      sendPhoto: () =>
        Promise.reject({
          error_code: 400,
          description: "Bad Request: failed to get HTTP URL content",
        }),
      sendMessage: (_chat: number, text: string) => {
        posted = text;
        return Promise.resolve({ message_id: 5 });
      },
    },
  } as unknown as Bot<BotContext>;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input) =>
    Promise.resolve(
      Response.json(
        String(input).endsWith("/participants") ? [] : { ok: true },
      ),
    );
  try {
    const ref = await postAnnouncement(bot, event, 7);
    assertEquals([ref.media, ref.banner_key], ["text", "ban_1"]);
    assertStringIncludes(posted, description);
  } finally {
    globalThis.fetch = realFetch;
  }
});
