import { assertEquals } from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret");
Deno.env.set("TELEGRAM_BOT_TOKEN", "test-token-0000000000");
Deno.env.set("API_BASE_URL", "http://localhost:3000");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-00000000");

const { handleCalendar } = await import("../src/handlers/calendar.ts");
const { loadConfig } = await import("../src/config.ts");

/** The buttons `/calendar` answers with in a chat linked to no place. */
async function buttons(chat: { id: number; type: string }) {
  const cfg = loadConfig();
  const original = cfg.WEB_APP_BASE_URL;
  const realFetch = globalThis.fetch;
  cfg.WEB_APP_BASE_URL = "https://budu.example";
  globalThis.fetch = () => Promise.resolve(Response.json([]));
  // deno-lint-ignore no-explicit-any
  const replies: any[] = [];
  try {
    await handleCalendar({
      chat,
      from: { id: 7, language_code: "en" },
      reply: (_text: string, options: unknown) => {
        replies.push(options);
        return Promise.resolve();
      },
      // deno-lint-ignore no-explicit-any
    } as any);
  } finally {
    cfg.WEB_APP_BASE_URL = original;
    globalThis.fetch = realFetch;
  }
  assertEquals(replies.length, 1);
  return replies[0].reply_markup?.inline_keyboard;
}

Deno.test("/calendar: opens the Mini App in a private chat", async () => {
  assertEquals(await buttons({ id: 7, type: "private" }), [[{
    text: "📅 Calendar",
    web_app: { url: "https://budu.example/tg/calendar" },
  }]]);
});

Deno.test("/calendar: never a Mini App button in a group", async () => {
  assertEquals(await buttons({ id: -100, type: "supergroup" }), undefined);
});
