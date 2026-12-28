import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import {
  linkTelegramChatToPlace,
  unlinkTelegramChatFromPlace,
} from "@/lib/bot/places";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { z } from "zod";

type Params = { id?: string };

const Body = z.object({
  chat_id: z.number().int(),
  label: z.string().nullable().optional(),
  username: z.string().nullable().optional(),
  // Who is linking without a code; the code path has already checked.
  telegram_user_id: z.number().int().positive().optional(),
});

export const POST = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("telegramLink", parsed.error.flatten());
  }
  const { telegram_user_id: telegramUserId } = parsed.data;
  if (
    telegramUserId &&
    !(await isTelegramUserPlaceAdmin(telegramUserId, placeId))
  ) {
    throw errors.forbidden();
  }
  await linkTelegramChatToPlace({
    placeId,
    chatId: parsed.data.chat_id,
    label: parsed.data.label ?? null,
    username: parsed.data.username,
  });
  return { ok: true };
});

export const DELETE = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("telegramLink", parsed.error.flatten());
  }
  const removed = await unlinkTelegramChatFromPlace({
    placeId,
    chatId: parsed.data.chat_id,
  });
  return { ok: true, removed };
});
