import { z } from "zod";
import { getBookingDay, updateBookingSettings } from "@/lib/bookingAdmin";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { id?: string };

const Viewer = z.object({
  telegram_user_id: z.coerce.number().int().positive(),
});
const Change = Viewer.extend({ booking_enabled: z.boolean() });

/** The place in the path, if this Telegram user manages it. */
async function requireManagedPlace(
  params: Params | Promise<Params>,
  telegramUserId: number,
): Promise<string> {
  const { id } = await params;
  if (!id) {
    throw errors.missingParam("placeId");
  }
  if (!(await isTelegramUserPlaceAdmin(telegramUserId, id))) {
    throw errors.forbidden();
  }
  return id;
}

/** Today's bookings with names, for the place's admins. */
export const GET = botRoute<Params>(async (req, ctx) => {
  const parsed = Viewer.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!parsed.success) {
    throw errors.invalidPayload("bookings", parsed.error.flatten());
  }
  const placeId = await requireManagedPlace(
    ctx.params,
    parsed.data.telegram_user_id,
  );
  const { settings, date, bookings, events } = await getBookingDay(placeId);
  return {
    date,
    timezone: settings.timezone,
    booking_enabled: settings.booking_enabled,
    has_tables: settings.resources.some((r) => r.active),
    has_hours: settings.booking_hours.length > 0,
    bookings,
    events,
  };
});

/** Pause or reopen online booking. Bookings already made stay. */
export const PATCH = botRoute<Params>(async (req, ctx) => {
  const parsed = Change.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("bookings", parsed.error.flatten());
  }
  const { telegram_user_id: telegramUserId, ...change } = parsed.data;
  const placeId = await requireManagedPlace(ctx.params, telegramUserId);
  await updateBookingSettings(placeId, change);
  return { ok: true };
});
