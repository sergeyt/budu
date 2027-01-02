import { assertEquals } from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret");
Deno.env.set("TELEGRAM_BOT_TOKEN", "test-token-0000000000");
Deno.env.set("API_BASE_URL", "http://localhost:3000");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-00000000");

const { buildKeyboard } = await import("../src/services/announce.ts");
const { loadConfig } = await import("../src/config.ts");

const listButton = async (chatId: string | number) => {
  const { inline_keyboard } = await buildKeyboard("ev_1", {
    chat_id: chatId,
    botUsername: "budu_bot",
  });
  return { ...inline_keyboard[1][1] } as Record<string, unknown>;
};

Deno.test("list button: web_app in private chats", async () => {
  assertEquals((await listButton("42")).web_app, {
    url: `${loadConfig().API_BASE_URL}/tg/events/ev_1`,
  });
});

Deno.test("list button: never web_app in groups or channels", async () => {
  const cfg = loadConfig();
  const original = cfg.MINI_APP_SHORT_NAME;
  try {
    for (const chatId of [-1001234567890, "-1001234567890", "@club"]) {
      cfg.MINI_APP_SHORT_NAME = undefined;
      const dm = await listButton(chatId);
      assertEquals("web_app" in dm, false);
      assertEquals(String(dm.callback_data).startsWith("v1|list|ev_1|"), true);

      cfg.MINI_APP_SHORT_NAME = "events";
      const link = await listButton(chatId);
      assertEquals("web_app" in link, false);
      assertEquals(link.url, "https://t.me/budu_bot/events?startapp=ev_1");
    }
  } finally {
    cfg.MINI_APP_SHORT_NAME = original;
  }
});

Deno.test("more button: a link to the bot's chat, everywhere", async () => {
  for (const chatId of ["42", "-1001234567890"]) {
    const { inline_keyboard } = await buildKeyboard("ev_1", {
      chat_id: chatId,
      botUsername: "budu_bot",
    });
    assertEquals(inline_keyboard[1][2], {
      text: "⋯",
      url: "https://t.me/budu_bot?start=more_ev_1",
    });
  }
});
