import { z } from "zod";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { resolveBannerAssignment } from "@/lib/banners";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { carryBannerToEvents, refreshLater } from "@/lib/eventAdmin";
import { lockActivePlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { BannerAssignment } from "@/lib/validation";

type Params = { id?: string };

const Body = z
  .object({
    telegram_user_id: z.number().int().positive(),
    enabled: z.boolean().optional(),
    banner: BannerAssignment.optional(),
  })
  .refine((data) => data.enabled !== undefined || data.banner !== undefined);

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
  const { telegram_user_id: telegramUserId, enabled, banner } = parsed.data;
  const template = await prisma.eventTemplate.findUnique({
    where: { id },
    select: { place_id: true },
  });
  if (!template) {
    throw errors.templateNotFound();
  }
  if (!(await isTelegramUserPlaceAdmin(telegramUserId, template.place_id))) {
    throw errors.forbidden();
  }
  const bannerId =
    banner === undefined
      ? undefined
      : await resolveBannerAssignment(template.place_id, banner);
  let eventIds: string[] = [];
  await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, template.place_id);
    if (bannerId !== undefined) {
      eventIds = await carryBannerToEvents(tx, id, bannerId);
    }
    await tx.eventTemplate.update({
      where: { id },
      data: {
        ...(enabled !== undefined && { enabled }),
        ...(bannerId !== undefined && { banner_id: bannerId }),
      },
    });
  });
  refreshLater(eventIds);
  return { ok: true, place_id: template.place_id };
});
