import { z } from "zod";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { listPlaceBanners } from "@/lib/banners";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { id?: string };

const TelegramUserId = z.coerce.number().int().positive();

/** Banners this place has used. Telegram file ids are not included. */
export const GET = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = TelegramUserId.safeParse(
    new URL(req.url).searchParams.get("telegram_user_id"),
  );
  if (!parsed.success) {
    throw errors.invalidPayload("telegram_user_id", parsed.error.flatten());
  }
  if (!(await isTelegramUserPlaceAdmin(parsed.data, placeId))) {
    throw errors.forbidden();
  }
  return await listPlaceBanners(placeId);
});
