import { z } from "zod";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

type Params = { id?: string };

const Body = z.object({
  telegramUserId: z.number().int().positive(),
  enabled: z.boolean(),
});

/** Turn a template on or off. */
export const PATCH = botRoute<Params>(async (req, ctx) => {
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("template", parsed.error.flatten());
  }
  const { telegramUserId, enabled } = parsed.data;
  const template = await prisma.eventTemplate.findUnique({
    where: { id },
    select: { placeId: true },
  });
  if (!template) {
    throw errors.templateNotFound();
  }
  if (!(await isTelegramUserPlaceAdmin(telegramUserId, template.placeId))) {
    throw errors.forbidden();
  }
  await prisma.eventTemplate.update({ where: { id }, data: { enabled } });
  return { ok: true };
});
