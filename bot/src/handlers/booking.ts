import { type Bot, GrammyError, InlineKeyboard } from "grammy";
import { DateTime } from "luxon";
import { api, ApiError, type BotDaySlots } from "@/api/client.ts";
import type { BotContext } from "@/context.ts";
import { localeFrom, tr } from "@/i18n.ts";
import { scheduleAnnouncementRefresh } from "@/services/announce.ts";
import { dayText, packTime, slotText } from "@/services/bookingText.ts";

/**
 * `/book` and `/my` — booking a table with buttons, in a private chat.
 *
 * Buttons carry `bk:<step>:…` and `my:<step>:…`. They are not signed: every
 * step asks the server again, which also checks whose booking it is.
 *
 * bk:places                     choose a place
 * bk:days:<place>:<offset>      choose a day
 * bk:day:<place>:<date>         choose a time
 * bk:slot:<place>:<date>:<time> choose a table
 * bk:ask:<table>:<date>:<time>  confirm
 * bk:go:<table>:<date>:<time>   book
 */
type View = { text: string; keyboard: InlineKeyboard };

const DAYS_PER_PAGE = 14;

const unpackDate = (raw: string) =>
  `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6)}`;
const packDate = (date: string) => date.replaceAll("-", "");

async function placesView(ctx: BotContext): Promise<View> {
  const places = await api.bookings.places();
  if (places.length === 1) {
    return await daysView(ctx, places[0].id, 0);
  }
  const keyboard = new InlineKeyboard();
  for (const place of places) {
    keyboard.text(place.name, `bk:days:${place.id}:0`).row();
  }
  return {
    text: tr(
      ctx,
      places.length > 0 ? "booking.pick_place" : "booking.no_places",
    ),
    keyboard,
  };
}

async function daysView(
  ctx: BotContext,
  placeId: string,
  offset: number,
): Promise<View> {
  const places = await api.bookings.places();
  const place = places.find((p) => p.id === placeId);
  const keyboard = new InlineKeyboard();
  if (!place) {
    return { text: tr(ctx, "booking.closed"), keyboard };
  }
  const dayAt = (i: number) =>
    DateTime.fromISO(place.first_date).plus({ days: i }).toISODate() ?? "";
  for (let i = 0; i < DAYS_PER_PAGE; i++) {
    const date = dayAt(offset + i);
    if (date > place.last_date) {
      break;
    }
    keyboard.text(
      dayText(date, localeFrom(ctx)),
      `bk:day:${placeId}:${packDate(date)}`,
    );
    if (i % 2 === 1) {
      keyboard.row();
    }
  }
  keyboard.row();
  if (offset > 0) {
    keyboard.text(
      tr(ctx, "booking.earlier_days"),
      `bk:days:${placeId}:${Math.max(0, offset - DAYS_PER_PAGE)}`,
    );
  }
  if (dayAt(offset + DAYS_PER_PAGE) <= place.last_date) {
    keyboard.text(
      tr(ctx, "booking.more_days"),
      `bk:days:${placeId}:${offset + DAYS_PER_PAGE}`,
    );
  }
  if (places.length > 1) {
    keyboard.row().text(tr(ctx, "booking.back"), "bk:places");
  }
  return { text: tr(ctx, "booking.pick_day", { place: place.name }), keyboard };
}

function timesView(ctx: BotContext, day: BotDaySlots, date: string): View {
  const free = day.slots.filter((s) => s.free_resource_ids.length > 0);
  const keyboard = new InlineKeyboard();
  free.forEach((slot, i) => {
    const time = DateTime.fromISO(slot.start_at, { zone: day.timezone })
      .toFormat("HH:mm");
    keyboard.text(
      `${time} (${slot.free_resource_ids.length})`,
      `bk:slot:${day.place_id}:${packDate(date)}:${packTime(slot.start_at)}`,
    );
    if (i % 3 === 2) {
      keyboard.row();
    }
  });
  keyboard.row().text(
    tr(ctx, "booking.back"),
    `bk:days:${day.place_id}:0`,
  );
  const key = !day.booking_enabled
    ? "booking.closed"
    : free.length > 0
    ? "booking.pick_time"
    : "booking.no_times";
  return {
    text: tr(ctx, key, {
      place: day.place_name,
      day: dayText(date, localeFrom(ctx)),
    }),
    keyboard,
  };
}

/** The slot behind a button, if it is still ahead and something is free. */
const findSlot = (day: BotDaySlots, time: string) =>
  day.slots.find((s) =>
    packTime(s.start_at) === time && s.free_resource_ids.length > 0
  );

type Slot = BotDaySlots["slots"][number];

function tablesView(
  ctx: BotContext,
  day: BotDaySlots,
  date: string,
  slot: Slot,
): View {
  const button = (resourceId: string) =>
    `bk:ask:${resourceId}:${packDate(date)}:${packTime(slot.start_at)}`;
  const free = day.resources.filter((r) =>
    slot.free_resource_ids.includes(r.id)
  );
  const keyboard = new InlineKeyboard();
  if (free.length > 1) {
    // Picked now, so confirming twice can't take a second table.
    keyboard.text(tr(ctx, "booking.any_table"), button(free[0].id)).row();
  }
  free.forEach((resource, i) => {
    keyboard.text(resource.name, button(resource.id));
    if (i % 2 === 1) {
      keyboard.row();
    }
  });
  keyboard.row().text(
    tr(ctx, "booking.back"),
    `bk:day:${day.place_id}:${packDate(date)}`,
  );
  return {
    text: tr(ctx, "booking.pick_table", {
      place: day.place_name,
      when: slotText(slot, day.timezone, localeFrom(ctx)),
    }),
    keyboard,
  };
}

function confirmView(
  ctx: BotContext,
  day: BotDaySlots,
  date: string,
  slot: Slot,
  resourceId: string,
): View {
  const tail = `${packDate(date)}:${packTime(slot.start_at)}`;
  return {
    text: tr(ctx, "booking.confirm", {
      place: day.place_name,
      when: slotText(slot, day.timezone, localeFrom(ctx)),
      table: day.resources.find((r) => r.id === resourceId)?.name ?? "",
    }),
    keyboard: new InlineKeyboard()
      .text(tr(ctx, "booking.book"), `bk:go:${resourceId}:${tail}`)
      .row()
      .text(tr(ctx, "booking.back"), `bk:slot:${day.place_id}:${tail}`),
  };
}

async function userIdOf(from: NonNullable<BotContext["from"]>) {
  const user = await api.users.findOrCreateTelegram(from.id, {
    username: from.username,
    first_name: from.first_name,
  });
  return user.id;
}

const markup = ({ keyboard }: View) => ({
  inline_keyboard: keyboard.inline_keyboard.filter((row) => row.length > 0),
});

/** Edit the menu message; a repeated tap leaves it as it is. */
async function show(ctx: BotContext, view: View): Promise<void> {
  try {
    await ctx.editMessageText(view.text, { reply_markup: markup(view) });
  } catch (err) {
    if (
      !(err instanceof GrammyError &&
        err.description.includes("message is not modified"))
    ) {
      throw err;
    }
  }
}

const ERROR_KEYS: Record<string, string> = {
  SLOT_TAKEN: "booking.slot_taken",
  SLOT_NOT_OFFERED: "booking.slot_gone",
  BOOKING_CLOSED: "booking.closed",
  BOOKING_LIMIT_REACHED: "booking.limit",
  BOOKING_CANCEL_TOO_LATE: "booking.too_late",
  BOOKING_NOT_FOUND: "booking.gone",
  PLACE_NOT_FOUND: "booking.closed",
};

function errorText(ctx: BotContext, err: unknown): string {
  const key = err instanceof ApiError && err.code && ERROR_KEYS[err.code];
  if (!key) {
    console.error("[booking] action failed", err);
    return tr(ctx, "booking.failed");
  }
  const details = (err as ApiError).details as { limit?: number } | undefined;
  return tr(ctx, key, { count: details?.limit ?? "" });
}

async function handleBookingTap(ctx: BotContext): Promise<void> {
  const from = ctx.from;
  const [, step, id = "", second = "", time = ""] =
    ctx.callbackQuery?.data?.split(":") ?? [];
  if (!from) {
    return;
  }
  const date = unpackDate(second);
  /** Say why, and show what is free now. */
  const startOver = async (text: string, day: BotDaySlots) => {
    await ctx.answerCallbackQuery({ text, show_alert: true });
    await show(ctx, timesView(ctx, day, date));
  };

  try {
    switch (step) {
      case "places":
        await show(ctx, await placesView(ctx));
        break;
      case "days":
        await show(ctx, await daysView(ctx, id, Number(second) || 0));
        break;
      case "day":
        await show(
          ctx,
          timesView(
            ctx,
            await api.bookings.slots({ place_id: id }, date),
            date,
          ),
        );
        break;
      case "slot": {
        const day = await api.bookings.slots({ place_id: id }, date);
        const slot = findSlot(day, time);
        if (!slot) {
          return await startOver(tr(ctx, "booking.slot_gone"), day);
        }
        await show(ctx, tablesView(ctx, day, date, slot));
        break;
      }
      case "ask": {
        const day = await api.bookings.slots({ resource_id: id }, date);
        const slot = findSlot(day, time);
        if (!slot?.free_resource_ids.includes(id)) {
          return await startOver(tr(ctx, "booking.slot_taken"), day);
        }
        await show(ctx, confirmView(ctx, day, date, slot, id));
        break;
      }
      case "go":
        try {
          const booking = await api.bookings.book(await userIdOf(from), {
            resource_id: id,
            start_at: new Date(parseInt(time, 36) * 60_000).toISOString(),
          });
          await show(ctx, {
            text: tr(ctx, "booking.booked", {
              place: booking.place_name,
              when: slotText(booking, booking.place_timezone, localeFrom(ctx)),
              table: booking.resource_name,
            }),
            keyboard: new InlineKeyboard().text(
              tr(ctx, "booking.my"),
              "my:list",
            ),
          });
        } catch (err) {
          const code = err instanceof ApiError ? err.code : undefined;
          if (code !== "SLOT_TAKEN" && code !== "SLOT_NOT_OFFERED") {
            throw err;
          }
          return await startOver(
            errorText(ctx, err),
            await api.bookings.slots({ resource_id: id }, date),
          );
        }
        break;
    }
    await ctx.answerCallbackQuery();
  } catch (err) {
    await ctx.answerCallbackQuery({
      text: errorText(ctx, err),
      show_alert: true,
    });
  }
}

/** Bookings and events ahead, soonest first. */
async function ownPlans(ctx: BotContext, userId: string) {
  const { bookings, events } = await api.bookings.mine(userId);
  const locale = localeFrom(ctx);
  return [
    ...bookings.map((b) => ({
      ref: `b:${b.id}`,
      start_at: b.start_at,
      text: `${
        slotText(b, b.place_timezone, locale)
      } · ${b.resource_name} · ${b.place_name}`,
      can_cancel: Date.parse(b.cancel_until) >= Date.now(),
    })),
    ...events.map((e) => ({
      ref: `e:${e.id}`,
      start_at: e.start_at,
      text: `${
        slotText(e, e.place_timezone, locale)
      } · ${e.title} · ${e.place_name}${
        e.status === "RESERVED" ? ` (${tr(ctx, "booking.waitlist")})` : ""
      }`,
      can_cancel: true,
    })),
  ].sort((a, b) => a.start_at.localeCompare(b.start_at));
}

async function myView(ctx: BotContext, userId: string): Promise<View> {
  const plans = await ownPlans(ctx, userId);
  const open = plans.filter((p) => p.can_cancel);
  const locked = plans.filter((p) => !p.can_cancel);
  const keyboard = new InlineKeyboard();
  for (const plan of open) {
    keyboard.text(plan.text, `my:ask:${plan.ref}`).row();
  }
  const parts = [
    locked.length > 0 &&
    [tr(ctx, "booking.my_locked"), ...locked.map((p) => `• ${p.text}`)]
      .join("\n"),
    open.length > 0 && tr(ctx, "booking.my_title"),
    plans.length === 0 && tr(ctx, "booking.my_empty"),
  ].filter(Boolean);
  return {
    text: parts.join("\n\n"),
    keyboard: keyboard.text(tr(ctx, "booking.new"), "bk:places"),
  };
}

function handleMyTap(bot: Bot<BotContext>) {
  return async (ctx: BotContext): Promise<void> => {
    const from = ctx.from;
    const [, step, kind, id] = ctx.callbackQuery?.data?.split(":") ?? [];
    if (!from) {
      return;
    }
    const ref = `${kind}:${id}`;
    try {
      const userId = await userIdOf(from);
      let toast: string | undefined;
      if (step === "ask") {
        const plan = (await ownPlans(ctx, userId)).find((p) => p.ref === ref);
        if (plan) {
          await show(ctx, {
            text: tr(ctx, "booking.confirm_cancel", { what: plan.text }),
            keyboard: new InlineKeyboard()
              .text(tr(ctx, "booking.do_cancel"), `my:del:${ref}`)
              .row()
              .text(tr(ctx, "booking.keep"), "my:list"),
          });
          await ctx.answerCallbackQuery();
          return;
        }
        toast = tr(ctx, "booking.gone");
      }
      if (step === "del") {
        if (kind === "b") {
          await api.bookings.cancel(userId, id);
        } else {
          await api.announcements.cancel(id, userId);
          scheduleAnnouncementRefresh(bot, id);
        }
        toast = tr(ctx, "booking.cancelled");
      }
      await show(ctx, await myView(ctx, userId));
      await ctx.answerCallbackQuery({ text: toast });
    } catch (err) {
      await ctx.answerCallbackQuery({
        text: errorText(ctx, err),
        show_alert: true,
      });
    }
  };
}

export function registerBooking(bot: Bot<BotContext>): void {
  const command = (
    name: string,
    view: (
      ctx: BotContext,
      from: NonNullable<BotContext["from"]>,
    ) => Promise<View>,
  ) =>
    bot.command(name, async (ctx) => {
      if (ctx.chat.type !== "private" || !ctx.from) {
        await ctx.reply(tr(ctx, "booking.dm_only"));
        return;
      }
      const reply = await view(ctx, ctx.from);
      await ctx.reply(reply.text, { reply_markup: markup(reply) });
    });

  command("book", (ctx) => placesView(ctx));
  command("my", async (ctx, from) => await myView(ctx, await userIdOf(from)));
  bot.callbackQuery(/^bk:/, handleBookingTap);
  bot.callbackQuery(/^my:/, handleMyTap(bot));
}
