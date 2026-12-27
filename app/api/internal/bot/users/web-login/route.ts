import { findOrCreateTelegramUser } from "@/lib/bot/users";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { createWebLoginToken } from "@/lib/telegramLinkCode";
import { parseEventId } from "@/lib/signInReturn";
import { z } from "zod";

const Body = z.object({
  telegram_user_id: z.number().int().positive(),
  username: z.string().optional(),
  first_name: z.string().optional(),
  event_id: z.string().optional(),
});

function appOrigin(): string {
  const url = process.env.AUTH_URL?.replace(/\/+$/, "");
  if (!url) {
    throw errors.missingParam("AUTH_URL");
  }
  return url;
}

/** Mint a short-lived web magic-login URL for a Telegram identity. */
export const POST = botRoute(async (req) => {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("webLogin", parsed.error.flatten());
  }
  const user = await findOrCreateTelegramUser(parsed.data);
  const token = createWebLoginToken(user.id);
  const url = new URL("/api/auth/telegram-login", appOrigin());
  url.searchParams.set("token", token);
  const eventId = parseEventId(parsed.data.event_id);
  if (eventId) {
    url.searchParams.set("event", eventId);
  }
  return { url: url.toString() };
});
