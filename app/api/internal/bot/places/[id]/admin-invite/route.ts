import { z } from "zod";
import { createAdminInvite } from "@/lib/bot/adminInvites";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { id?: string };

const Body = z.object({ telegram_user_id: z.number().int().positive() });

export const POST = botRoute<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("admin invite", parsed.error.flatten());
  }
  return await createAdminInvite(parsed.data.telegram_user_id, placeId);
});
