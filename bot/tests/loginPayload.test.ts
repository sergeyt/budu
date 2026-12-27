import { assertEquals } from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret");
Deno.env.set("TELEGRAM_BOT_TOKEN", "test-token-0000000000");
Deno.env.set("API_BASE_URL", "http://localhost:3000");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-00000000");

const { parseLoginPayload } = await import("../src/handlers/login.ts");

Deno.test("login payload: plain, with an event, and unrelated", () => {
  assertEquals(parseLoginPayload("login"), {});
  assertEquals(parseLoginPayload("login_ev_abc"), { event_id: "ev_abc" });
  assertEquals(parseLoginPayload("login_"), { event_id: undefined });
  assertEquals(parseLoginPayload("ev_abc"), null);
  assertEquals(parseLoginPayload(null), null);
});

Deno.test("login payload: fits Telegram's 64-character limit", () => {
  const materializedId = `ev_${"a".repeat(32)}`;
  assertEquals(`login_${materializedId}`.length <= 64, true);
});
