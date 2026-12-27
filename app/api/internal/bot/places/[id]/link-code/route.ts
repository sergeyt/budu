import { z } from "zod";
import { isTelegramSuperAdmin } from "@/lib/bot/admin";
import { findPlaceById } from "@/lib/bot/places";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { createLinkCode } from "@/lib/telegramLinkCode";

type Params = { id?: string };

const Body = z.object({ telegram_user_id: z.number().int().positive() });

/** Super-admins only, like the web console. */
export const POST = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("link code", parsed.error.flatten());
  }
  if (!(await isTelegramSuperAdmin(parsed.data.telegram_user_id))) {
    throw errors.forbidden();
  }
  if (!(await findPlaceById(placeId))) {
    throw errors.placeNotFound();
  }
  return { code: createLinkCode(placeId) };
});
