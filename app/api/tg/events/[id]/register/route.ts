import { findOrCreateTelegramUser } from "@/lib/bot/users";
import { errorMiddleware, errors, type RouteContext } from "@/lib/error";
import { cancelAndNotify, registerAndNotify } from "@/lib/registrationFlow";
import { requireTelegramInitData } from "@/lib/tg-api-auth";
import { loadTgEvent } from "@/lib/tgEvent";

type Params = { id?: string };

async function identify(req: Request, ctx: RouteContext<Params>) {
  const { user } = requireTelegramInitData(req);
  if (!user) {
    throw errors.unauthorized();
  }
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("id");
  }
  const { id: userId } = await findOrCreateTelegramUser({
    telegram_user_id: user.id,
    username: user.username,
    first_name: user.first_name,
  });
  return { event_id: eventId, user_id: userId, telegram_user_id: user.id };
}

/** Mini App sign-up. Repeating it returns the current status. */
export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const {
    event_id: eventId,
    user_id: userId,
    telegram_user_id: telegramUserId,
  } = await identify(req, ctx);
  await registerAndNotify(req, eventId, userId);
  return await loadTgEvent(eventId, telegramUserId);
});

export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const {
    event_id: eventId,
    user_id: userId,
    telegram_user_id: telegramUserId,
  } = await identify(req, ctx);
  await cancelAndNotify(req, eventId, userId);
  return await loadTgEvent(eventId, telegramUserId);
});
