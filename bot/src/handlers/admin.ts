import { type Bot, type Context, InlineKeyboard } from "grammy";
import { createConversation } from "@grammyjs/conversations";
import {
  CAPTION_LIMIT,
  escapeHtml,
  formatEventWhen,
  isPhotoRejected,
} from "@budu/api-client/announcement";
import {
  type AdminBookings,
  api,
  ApiError,
  type EventRow,
} from "@/api/client.ts";
import { webAppBaseUrl } from "@/config.ts";
import type { BotContext, BotConversation } from "@/context.ts";
import { type Locale, localeFrom, t, tr } from "@/i18n.ts";
import { readText } from "@/services/conversation.ts";
import { dayText, timesText } from "@/services/bookingText.ts";
import { formatDays } from "@/services/days.ts";
import { editMenu } from "@/services/menu.ts";

/** `t.me/<bot>?start=adm_<token>` opens an admin invite. */
const INVITE_PREFIX = "adm_";

/**
 * `/admin` — a menu for managing places from a private chat.
 *
 * Buttons carry `adm:<view>:<id>`. They are not signed: the server checks the
 * rights of whoever taps, on every request.
 */
type View = {
  text: string;
  keyboard: InlineKeyboard;
  /** The banner, shown above the text. */
  photo?: string;
};

async function placesView(ctx: BotContext, userId: number): Promise<View> {
  const places = await api.admin.listPlaces(userId);
  const keyboard = new InlineKeyboard();
  for (const place of places) {
    keyboard.text(place.name, `adm:place:${place.id}`).row();
  }
  return {
    text: tr(ctx, places.length > 0 ? "admin.pick_place" : "wizard.no_places"),
    keyboard,
  };
}

async function placeView(
  ctx: BotContext,
  userId: number,
  placeId: string,
): Promise<View> {
  const { place, is_super_admin: isSuperAdmin } = await api.admin.getPlace(
    placeId,
    userId,
  );
  const keyboard = new InlineKeyboard()
    .text(tr(ctx, "admin.events"), `adm:events:${placeId}`)
    .text(tr(ctx, "admin.templates"), `adm:tpls:${placeId}`)
    .row()
    .text(tr(ctx, "admin.bookings"), `adm:bookings:${placeId}`)
    .row()
    .text(tr(ctx, "admin.invite"), `adm:invite:${placeId}`)
    .row();
  if (isSuperAdmin) {
    keyboard.text(tr(ctx, "admin.link_chat"), `adm:link:${placeId}`).row();
  }
  const base = webAppBaseUrl();
  // Telegram rejects the whole message when a button links to localhost.
  if (base.startsWith("https://")) {
    keyboard
      .webApp(
        tr(ctx, "admin.calendar"),
        `${base}/tg/calendar?place=${placeId}`,
      )
      .row()
      .url(tr(ctx, "admin.web"), `${base}/admin/places/${placeId}/calendar`)
      .row();
  }
  return {
    text: `📍 <b>${escapeHtml(place.name)}</b>`,
    keyboard: keyboard.text(tr(ctx, "admin.back"), "adm:places:"),
  };
}

async function eventsView(
  ctx: BotContext,
  userId: number,
  placeId: string,
): Promise<View> {
  const { events } = await api.admin.getPlace(placeId, userId);
  const keyboard = new InlineKeyboard();
  for (const event of events) {
    const when = formatEventWhen(
      event.start_at,
      event.place_timezone,
      localeFrom(ctx),
    );
    keyboard.text(`${when} · ${event.title}`, `adm:event:${event.id}`).row();
  }
  return {
    text: tr(
      ctx,
      events.length > 0 ? "admin.events_title" : "admin.events_empty",
    ),
    keyboard: keyboard.text(tr(ctx, "admin.back"), `adm:place:${placeId}`),
  };
}

async function eventText(ctx: Context, event: EventRow): Promise<string> {
  const participants = await api.events.listParticipants(event.id);
  const count = (status: string) =>
    participants.filter((p) => p.status === status).length;
  return [
    `<b>${escapeHtml(event.title)}</b> — ${escapeHtml(event.place_name)}`,
    `🗓 ${
      formatEventWhen(event.start_at, event.place_timezone, localeFrom(ctx))
    }`,
    tr(ctx, "admin.taken", {
      confirmed: count("CONFIRMED"),
      capacity: event.capacity ?? "∞",
    }),
    tr(ctx, "admin.waiting", { count: count("RESERVED") }),
  ].join("\n");
}

async function eventView(ctx: Context, eventId: string): Promise<View> {
  const event = await api.events.findById(eventId);
  if (!event) {
    return {
      text: tr(ctx, "registration.event_not_found"),
      keyboard: new InlineKeyboard().text(tr(ctx, "admin.back"), "adm:places:"),
    };
  }
  const keyboard = new InlineKeyboard();
  if (event.status !== "CANCELLED") {
    keyboard
      .text(tr(ctx, "admin.change_capacity"), `adm:cap:${eventId}`)
      .row()
      .text(tr(ctx, "admin.banner"), `adm:banner:${eventId}`)
      .row()
      .text(tr(ctx, "admin.cancel_event"), `adm:cancel:${eventId}`)
      .row();
  }
  return {
    text: await eventText(ctx, event),
    photo: event.banner?.value,
    keyboard: keyboard.text(
      tr(ctx, "admin.back"),
      `adm:events:${event.place_id}`,
    ),
  };
}

async function templatesView(
  ctx: BotContext,
  userId: number,
  placeId: string,
): Promise<View> {
  const { templates } = await api.admin.getPlace(placeId, userId);
  const keyboard = new InlineKeyboard();
  for (const tpl of templates) {
    const days = formatDays(tpl.days_of_week, localeFrom(ctx));
    keyboard
      .text(
        `${tpl.enabled ? "✅" : "⏸"} ${days} ${
          tpl.local_time.slice(0, 5)
        } · ${tpl.title}`,
        `adm:${tpl.enabled ? "off" : "on"}:${tpl.id}:${placeId}`,
      )
      .text(
        `${tr(ctx, "admin.banner")}${tpl.banner ? " ✓" : ""}`,
        `adm:tbanner:${tpl.id}:${placeId}`,
      )
      .row();
  }
  return {
    text: tr(
      ctx,
      templates.length > 0 ? "admin.templates_title" : "admin.templates_empty",
    ),
    keyboard: keyboard.text(tr(ctx, "admin.back"), `adm:place:${placeId}`),
  };
}

/** Telegram allows 4096 characters; the rest is for the texts around. */
const MAX_LIST_CHARS = 3000;

/** What is still ahead today, one line per time and purpose. */
export function bookingLines(
  day: AdminBookings,
  now: number,
  locale: Locale,
): string[] {
  const rows = new Map<string, { start_at: string; tables: string[] }>();
  const add = (
    range: { start_at: string; end_at: string },
    what: string,
    table?: string,
  ) => {
    if (Date.parse(range.end_at) <= now) {
      return;
    }
    // Tables closed or booked together share a line.
    const key = `${timesText(range, day.timezone)} · ${what}`;
    const row = rows.get(key) ?? { start_at: range.start_at, tables: [] };
    rows.set(key, table ? { ...row, tables: [...row.tables, table] } : row);
  };
  for (const event of day.events) {
    add(event, `🏆 ${event.title}`);
  }
  for (const b of day.bookings) {
    const who = [b.player_name, b.note].filter(Boolean).join(", ") ||
      t(locale, "admin.booking_player");
    add(b, b.type === "BLOCK" ? `⛔ ${who}` : who, b.resource_name);
  }
  return [...rows]
    .sort(([, a], [, b]) => a.start_at.localeCompare(b.start_at))
    .map(([key, { tables }]) =>
      escapeHtml(tables.length > 0 ? `${key} · ${tables.join(", ")}` : key)
    );
}

async function bookingsView(
  ctx: BotContext,
  userId: number,
  placeId: string,
): Promise<View> {
  const day = await api.admin.todayBookings(placeId, userId);
  const lines = bookingLines(day, Date.now(), localeFrom(ctx));
  const listed: string[] = [];
  let size = 0;
  for (const line of lines) {
    size += line.length + 1;
    if (size > MAX_LIST_CHARS) {
      break;
    }
    listed.push(line);
  }
  const ready = day.has_tables && day.has_hours;
  const text = [
    `<b>${
      tr(ctx, "admin.bookings_title", {
        day: dayText(day.date, localeFrom(ctx)),
      })
    }</b>`,
    listed.join("\n") || tr(ctx, "admin.bookings_empty"),
    listed.length < lines.length &&
    tr(ctx, "admin.bookings_more", { count: lines.length - listed.length }),
    tr(
      ctx,
      !ready
        ? "admin.booking_setup"
        : day.booking_enabled
        ? "admin.booking_on"
        : "admin.booking_off",
    ),
  ].filter(Boolean).join("\n\n");

  const keyboard = new InlineKeyboard();
  if (day.booking_enabled) {
    keyboard.text(tr(ctx, "admin.booking_pause"), `adm:pause:${placeId}`).row();
  } else if (ready) {
    keyboard.text(tr(ctx, "admin.booking_open"), `adm:open:${placeId}`).row();
  }
  keyboard.text(tr(ctx, "admin.refresh"), `adm:bookings:${placeId}`).row();
  const base = webAppBaseUrl();
  if (base.startsWith("https://")) {
    keyboard
      .url(tr(ctx, "admin.web"), `${base}/admin/places/${placeId}/booking`)
      .row();
  }
  return {
    text,
    keyboard: keyboard.text(tr(ctx, "admin.back"), `adm:place:${placeId}`),
  };
}

function errorText(ctx: Context, err: unknown): string {
  const code = err instanceof ApiError ? err.code : undefined;
  if (code === "FORBIDDEN") {
    return tr(ctx, "admin.forbidden");
  }
  if (code === "EVENT_CANCELLED") {
    return tr(ctx, "admin.event_cancelled");
  }
  console.error("[admin] action failed", err);
  return tr(ctx, "admin.failed");
}

function httpsUrl(text: string): string | null {
  try {
    const url = new URL(text);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function bannerView(
  ctx: Context,
  userId: number,
  target: {
    kind: "event" | "template";
    id: string;
    placeId: string;
    back: string;
    current?: string;
  },
): Promise<View> {
  const banners = await api.admin.listBanners(target.placeId, userId);
  const keyboard = new InlineKeyboard();
  const setAction = target.kind === "event" ? "bset" : "tbset";
  for (const banner of banners) {
    const label = banner.kind === "URL" && banner.url
      ? banner.url.slice(0, 40)
      : tr(ctx, "admin.banner_photo");
    // A recurring event's id leaves no room for a whole banner id in the
    // 64 bytes of callback_data.
    const ref = target.kind === "event" ? banner.id.slice(-10) : banner.id;
    keyboard.text(label, `adm:${setAction}:${target.id}:${ref}`).row();
  }
  const sendAction = target.kind === "event" ? "bsend" : "tbsend";
  const clearAction = target.kind === "event" ? "bclear" : "tbclear";
  keyboard
    .text(tr(ctx, "admin.banner_send"), `adm:${sendAction}:${target.id}`)
    .row()
    .text(tr(ctx, "admin.banner_clear"), `adm:${clearAction}:${target.id}`)
    .row()
    .text(tr(ctx, "admin.back"), target.back);
  return {
    text: tr(ctx, "admin.banner_prompt"),
    keyboard,
    photo: target.current,
  };
}

async function templateBannerView(
  ctx: Context,
  userId: number,
  templateId: string,
  placeId: string,
): Promise<View> {
  const { templates } = await api.admin.getPlace(placeId, userId);
  return await bannerView(ctx, userId, {
    kind: "template",
    id: templateId,
    placeId,
    back: `adm:tpls:${placeId}`,
    current: templates.find((tpl) => tpl.id === templateId)?.banner?.value,
  });
}

async function sendView(ctx: Context, view: View): Promise<void> {
  const options = {
    parse_mode: "HTML" as const,
    reply_markup: view.keyboard,
  };
  // A long title can outgrow a caption, which holds less than a message.
  if (view.photo && view.text.length <= CAPTION_LIMIT) {
    try {
      await ctx.replyWithPhoto(view.photo, {
        ...options,
        caption: view.text,
      });
      return;
    } catch (err) {
      if (!isPhotoRejected(err)) {
        throw err;
      }
    }
  }
  await ctx.reply(view.text, options);
}

/** Telegram can't edit text into a photo or back, so those are sent anew. */
async function show(ctx: Context, view: View): Promise<void> {
  if (!view.photo && !ctx.callbackQuery?.message?.photo) {
    await editMenu(ctx, view.text, {
      parse_mode: "HTML",
      reply_markup: view.keyboard,
    });
    return;
  }
  await sendView(ctx, view);
  // The old menu stays if Telegram won't delete it.
  await ctx.deleteMessage().catch((err) => {
    console.warn("[admin] menu delete failed", err);
  });
}

/** The menu behind an announcement's "⋯" button. */
export async function handleEventMore(
  ctx: Context,
  eventId: string,
): Promise<void> {
  const from = ctx.from;
  // Telegram rejects `web_app` buttons outside private chats.
  if (!from || ctx.chat?.type !== "private") {
    return;
  }
  const event = await api.events.findById(eventId);
  if (!event) {
    await ctx.reply(tr(ctx, "start.event_not_found"));
    return;
  }
  const keyboard = new InlineKeyboard();
  const base = webAppBaseUrl();
  if (base.startsWith("https://")) {
    keyboard.webApp(tr(ctx, "more.open"), `${base}/tg/events/${eventId}`).row();
  }
  if (event.status !== "CANCELLED") {
    const places = await api.admin.listPlaces(from.id);
    if (places.some((place) => place.id === event.place_id)) {
      keyboard.text(tr(ctx, "admin.banner"), `adm:banner:${eventId}`);
    }
  }
  await sendView(ctx, {
    text: `🏓 <b>${escapeHtml(event.title)}</b> — ${
      escapeHtml(event.place_name)
    }\n🗓 ${
      formatEventWhen(event.start_at, event.place_timezone, localeFrom(ctx))
    }`,
    photo: event.banner?.value,
    keyboard,
  });
}

async function handleMenuTap(ctx: BotContext): Promise<void> {
  const from = ctx.from;
  const [, action, id = "", placeId = ""] =
    ctx.callbackQuery?.data?.split(":") ?? [];
  if (!from) {
    return;
  }

  try {
    switch (action) {
      case "places":
        await show(ctx, await placesView(ctx, from.id));
        break;
      case "place":
        await show(ctx, await placeView(ctx, from.id, id));
        break;
      case "events":
        await show(ctx, await eventsView(ctx, from.id, id));
        break;
      case "event":
        await show(ctx, await eventView(ctx, id));
        break;
      case "tpls":
        await show(ctx, await templatesView(ctx, from.id, id));
        break;
      case "on":
      case "off":
        await api.admin.setTemplateEnabled(id, from.id, action === "on");
        await show(ctx, await templatesView(ctx, from.id, placeId));
        break;
      case "bookings":
        await show(ctx, await bookingsView(ctx, from.id, id));
        break;
      case "open":
      case "pause":
        await api.admin.setBookingEnabled(id, from.id, action === "open");
        await show(ctx, await bookingsView(ctx, from.id, id));
        break;
      case "invite": {
        const { token } = await api.admin.createInvite(id, from.id);
        const { place } = await api.admin.getPlace(id, from.id);
        await ctx.reply(
          tr(ctx, "admin.invite_link", {
            place: place.name,
            link:
              `https://t.me/${ctx.me.username}?start=${INVITE_PREFIX}${token}`,
          }),
          { link_preview_options: { is_disabled: true } },
        );
        break;
      }
      case "link": {
        const { code } = await api.admin.mintLinkCode(id, from.id);
        await ctx.reply(tr(ctx, "admin.link_code", { code }), {
          parse_mode: "HTML",
        });
        break;
      }
      case "banner": {
        const event = await api.events.findById(id);
        if (!event) {
          await show(ctx, {
            text: tr(ctx, "registration.event_not_found"),
            keyboard: new InlineKeyboard().text(
              tr(ctx, "admin.back"),
              "adm:places:",
            ),
          });
          break;
        }
        await show(
          ctx,
          await bannerView(ctx, from.id, {
            kind: "event",
            id: event.id,
            placeId: event.place_id,
            back: `adm:event:${event.id}`,
            current: event.banner?.value,
          }),
        );
        break;
      }
      case "tbanner":
        await show(ctx, await templateBannerView(ctx, from.id, id, placeId));
        break;
      case "bset": {
        const event = await api.events.findById(id);
        const banners = event
          ? await api.admin.listBanners(event.place_id, from.id)
          : [];
        const banner = banners.find((b) => b.id.endsWith(placeId));
        if (!banner) {
          throw new Error(`banner not found for event ${id}`);
        }
        await api.admin.setEventBanner(id, from.id, { id: banner.id });
        await show(ctx, await eventView(ctx, id));
        break;
      }
      case "tbset": {
        const saved = await api.admin.setTemplateBanner(id, from.id, {
          id: placeId,
        });
        await show(
          ctx,
          await templateBannerView(ctx, from.id, id, saved.place_id),
        );
        break;
      }
      case "bclear":
        await api.admin.setEventBanner(id, from.id, null);
        await show(ctx, await eventView(ctx, id));
        break;
      case "tbclear": {
        const saved = await api.admin.setTemplateBanner(id, from.id, null);
        await show(
          ctx,
          await templateBannerView(ctx, from.id, id, saved.place_id),
        );
        break;
      }
      case "bsend":
      case "tbsend":
        // Drop a question left unanswered, or both would read the next reply.
        await ctx.conversation.exitAll();
        await ctx.conversation.enter("admin_banner");
        break;
      case "cap":
      case "cancel":
        // Drop a question left unanswered, or both would read the next reply.
        await ctx.conversation.exitAll();
        await ctx.conversation.enter(
          action === "cap" ? "admin_capacity" : "admin_cancel",
        );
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

/** Ask until `parse` accepts the reply; undefined when cancelled. */
async function ask<T>(
  conversation: BotConversation,
  ctx: Context,
  keys: { prompt: string; invalid: string },
  parse: (text: string) => { value: T } | null,
): Promise<{ value: T } | undefined> {
  await ctx.reply(tr(ctx, keys.prompt));
  while (true) {
    const text = await readText(conversation);
    if (text === null) {
      return undefined;
    }
    const parsed = parse(text);
    if (parsed) {
      return parsed;
    }
    await ctx.reply(tr(ctx, keys.invalid));
  }
}

export function parseCapacity(text: string): { value: number | null } | null {
  if (text === "-") {
    return { value: null };
  }
  const value = Number(text);
  // Postgres INTEGER limit.
  return /^\d+$/.test(text) && value <= 2_147_483_647 ? { value } : null;
}

/** Run a change, then report the outcome in the chat. Null if it failed. */
async function runChange<T>(
  conversation: BotConversation,
  ctx: Context,
  doneKey: string,
  change: () => Promise<T>,
): Promise<{ result: T } | null> {
  const { done, text } = await conversation.external(async () => {
    try {
      const result = await change();
      return { done: { result }, text: tr(ctx, doneKey) };
    } catch (err) {
      return { done: null, text: errorText(ctx, err) };
    }
  });
  await ctx.reply(text);
  return done;
}

async function capacityConversation(
  conversation: BotConversation,
  ctx: Context,
): Promise<void> {
  const eventId = ctx.callbackQuery?.data?.split(":")[2];
  const from = ctx.from;
  if (!eventId || !from) {
    return;
  }
  const answer = await ask(conversation, ctx, {
    prompt: "admin.capacity_prompt",
    invalid: "admin.capacity_invalid",
  }, parseCapacity);
  if (answer) {
    await runChange(
      conversation,
      ctx,
      "admin.capacity_saved",
      () => api.admin.setCapacity(eventId, from.id, answer.value),
    );
  }
}

async function cancelConversation(
  conversation: BotConversation,
  ctx: Context,
): Promise<void> {
  const eventId = ctx.callbackQuery?.data?.split(":")[2];
  const from = ctx.from;
  if (!eventId || !from) {
    return;
  }
  const answer = await ask(
    conversation,
    ctx,
    { prompt: "admin.cancel_prompt", invalid: "admin.cancel_invalid" },
    (text) => text.length >= 3 && text.length <= 2000 ? { value: text } : null,
  );
  if (answer) {
    await runChange(
      conversation,
      ctx,
      "admin.cancel_done",
      () => api.admin.cancelEvent(eventId, from.id, answer.value),
    );
  }
}

/** Token from an `adm_<token>` start payload. */
export function parseInvitePayload(payload: string | null): string | null {
  return payload?.startsWith(INVITE_PREFIX)
    ? payload.slice(INVITE_PREFIX.length) || null
    : null;
}

export async function handleAdminInvite(
  ctx: Context,
  token: string,
): Promise<void> {
  const from = ctx.from;
  if (!from) {
    return;
  }
  try {
    const { place_name: placeName, already_admin: alreadyAdmin } = await api
      .admin
      .acceptInvite(
        token,
        from.id,
        { username: from.username, first_name: from.first_name },
      );
    await ctx.reply(
      tr(ctx, alreadyAdmin ? "admin.invite_already" : "admin.invite_accepted", {
        place: placeName,
      }),
    );
  } catch (err) {
    if (err instanceof ApiError && err.code === "ADMIN_INVITE_INVALID") {
      await ctx.reply(tr(ctx, "admin.invite_invalid"));
      return;
    }
    console.error("[admin] accepting an invite failed", err);
    await ctx.reply(tr(ctx, "admin.invite_failed"));
  }
}

/** Requires the conversations plugin (see `registerTemplateWizard`). */
async function readBanner(
  conversation: BotConversation,
  ctx: Context,
): Promise<
  { url: string } | { file_id: string; file_unique_id: string } | null
> {
  await ctx.reply(tr(ctx, "admin.banner_send_prompt"));
  while (true) {
    const next = await conversation.waitFor("message");
    const text = next.message?.text?.trim() ?? "";
    if (text.startsWith("/")) {
      await next.reply(tr(next, "wizard.cancelled"));
      return null;
    }
    const photo = next.message?.photo?.at(-1);
    if (photo) {
      return {
        file_id: photo.file_id,
        file_unique_id: photo.file_unique_id,
      };
    }
    const url = httpsUrl(text);
    if (url) {
      return { url };
    }
    await next.reply(tr(next, "admin.banner_invalid"));
  }
}

async function bannerConversation(
  conversation: BotConversation,
  ctx: Context,
): Promise<void> {
  const [, action, targetId] = ctx.callbackQuery?.data?.split(":") ?? [];
  const from = ctx.from;
  if (!targetId || !from) {
    return;
  }
  const choice = await readBanner(conversation, ctx);
  if (!choice) {
    return;
  }
  const saved = await runChange(
    conversation,
    ctx,
    "admin.banner_saved",
    () =>
      action === "tbsend"
        ? api.admin.setTemplateBanner(targetId, from.id, choice)
        : api.admin.setEventBanner(targetId, from.id, choice),
  );
  if (!saved) {
    return;
  }
  // Show the banner where it now is.
  const view = await conversation.external(() =>
    action === "tbsend"
      ? templateBannerView(ctx, from.id, targetId, saved.result.place_id)
      : eventView(ctx, targetId)
  );
  await sendView(ctx, view);
}

export function registerAdminMenu(bot: Bot<BotContext>): void {
  bot.use(createConversation(capacityConversation, "admin_capacity"));
  bot.use(createConversation(cancelConversation, "admin_cancel"));
  bot.use(createConversation(bannerConversation, "admin_banner"));

  bot.command("admin", async (ctx) => {
    if (ctx.chat.type !== "private" || !ctx.from) {
      await ctx.reply(tr(ctx, "admin.dm_only"));
      return;
    }
    const view = await placesView(ctx, ctx.from.id);
    await ctx.reply(view.text, { reply_markup: view.keyboard });
  });
  bot.callbackQuery(/^adm:/, handleMenuTap);
}
