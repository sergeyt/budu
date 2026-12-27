import { after } from "next/server";
import {
  cancelRegistration,
  registerUserForEvent,
} from "@/lib/bot/registrations";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";
import { notifyPromoted } from "@/lib/notifications/promotion";
import { z } from "zod";

type Params = { id?: string };

const Body = z.object({
  user_id: z.string().min(1),
});

export const POST = botRoute<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("register", parsed.error.flatten());
  }
  return await registerUserForEvent(eventId, parsed.data.user_id);
});

export const DELETE = botRoute<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("register", parsed.error.flatten());
  }
  const outcome = await cancelRegistration(eventId, parsed.data.user_id);
  const { promoted_user_id: promotedUserId } = outcome;
  if (promotedUserId) {
    after(() => notifyPromoted({ req, eventId, userId: promotedUserId }));
  }
  return outcome;
});
