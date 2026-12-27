import { z } from "zod";
import { requireManageableEvent } from "@/lib/bot/admin";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { cancelEvent, changeEvent } from "@/lib/eventAdmin";
import { CancelEvent } from "@/lib/validation";

type Params = { id?: string };

const telegramUserId = z.number().int().positive();
const ChangeCapacity = z.object({
  telegram_user_id: telegramUserId,
  capacity: z.number().int().nonnegative().nullable(),
});
const Cancel = CancelEvent.extend({ telegram_user_id: telegramUserId });

/** Change the number of places. */
export const PATCH = botRoute<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const parsed = ChangeCapacity.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("event", parsed.error.flatten());
  }
  const { telegram_user_id: telegramUserId, capacity } = parsed.data;
  await requireManageableEvent(telegramUserId, eventId);
  await changeEvent(req, eventId, { capacity });
  return { ok: true };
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
