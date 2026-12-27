import { z } from "zod";
import { getAdminPlace } from "@/lib/bot/adminPlace";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { id?: string };

const TelegramUserId = z.coerce.number().int().positive();

export const GET = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = TelegramUserId.safeParse(
    new URL(req.url).searchParams.get("telegramUserId"),
  );
  if (!parsed.success) {
    throw errors.invalidPayload("telegramUserId", parsed.error.flatten());
  }
  return await getAdminPlace(parsed.data, placeId);
});
