import { z } from "zod";
import { requireManageableEvent } from "@/lib/bot/admin";
import { resolveBannerAssignment } from "@/lib/banners";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { cancelEvent, changeEvent } from "@/lib/eventAdmin";
import { prisma } from "@/lib/prisma";
import { BannerAssignment, CancelEvent } from "@/lib/validation";

type Params = { id?: string };

const telegramUserId = z.number().int().positive();
const Change = z
  .object({
    telegram_user_id: telegramUserId,
    capacity: z.number().int().nonnegative().nullable().optional(),
    banner: BannerAssignment.optional(),
  })
  .refine((data) => data.capacity !== undefined || data.banner !== undefined);
const Cancel = CancelEvent.extend({ telegram_user_id: telegramUserId });

/** Change the number of places. */
export const PATCH = botRoute<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const parsed = Change.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("event", parsed.error.flatten());
  }
  const { telegram_user_id: telegramUserId, capacity, banner } = parsed.data;
  await requireManageableEvent(telegramUserId, eventId);
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { place_id: true },
  });
  if (!event) {
    throw errors.eventNotFound();
  }
  const bannerId =
    banner === undefined
      ? undefined
      : await resolveBannerAssignment(event.place_id, banner);
  await changeEvent(req, eventId, {
    ...(capacity !== undefined && { capacity }),
    ...(bannerId !== undefined && { banner_id: bannerId }),
  });
  return { ok: true, place_id: event.place_id };
});

/** Cancel the event. */
export const DELETE = botRoute<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const parsed = Cancel.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("cancel", parsed.error.flatten());
  }
  const { telegram_user_id: telegramUserId, reason } = parsed.data;
  await requireManageableEvent(telegramUserId, eventId);
  await cancelEvent(req, eventId, reason);
  return { ok: true };
});
