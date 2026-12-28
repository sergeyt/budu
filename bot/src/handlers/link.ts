import { type Context, InlineKeyboard } from "grammy";
import { escapeHtml } from "@budu/api-client/announcement";
import { verifyLinkCode } from "@/services/linkCode.ts";
import { api, ApiError, type BotPlace } from "@/api/client.ts";
import { tr } from "@/i18n.ts";
import { editMenu } from "@/services/menu.ts";

/** A signed code from the web app; anything else is part of a place name. */
const CODE = /^[\w-]{20,}\.[\w-]{20,}$/;

/** More places than this are found by name. */
const MAX_BUTTONS = 5;

function extractCode(text: string | undefined): string | null {
  if (!text) return null;
  const [, ...rest] = text.split(/\s+/);
  const code = rest.join(" ").trim();
  return code || null;
}

/** Chat name to keep, and the username the website may link to. */
function chatDetails(
  ctx: Context,
): { label: string | null; username?: string } {
  const chat = ctx.chat;
  if (!chat || chat.type === "private") {
    return { label: "Owner DM" };
  }
  return {
    label: chat.title ?? null,
    username: "username" in chat ? chat.username : undefined,
  };
}

async function linkAsAdmin(
  ctx: Context,
  place: BotPlace,
  telegramUserId: number,
): Promise<string> {
  const { label, username } = chatDetails(ctx);
  await api.places.linkTelegram(place.id, ctx.chat!.id, label, {
    username,
    telegram_user_id: telegramUserId,
  });
  return tr(ctx, "link.success", {
    name: escapeHtml(place.name),
    placeId: place.id,
  });
}

/** `/link` in a group: pick among the places the sender manages. */
async function pickPlace(ctx: Context, query: string | null): Promise<void> {
  const from = ctx.from;
  const isGroup = ctx.chat?.type === "group" ||
    ctx.chat?.type === "supergroup";
  // An anonymous admin posts as the group, so there is nobody to check.
  if (!isGroup || !from || ctx.msg?.sender_chat) {
    await ctx.reply(tr(ctx, "link.usage"), { parse_mode: "HTML" });
    return;
  }

  const places = await api.admin.listPlaces(from.id);
  if (places.length === 0) {
    await ctx.reply(tr(ctx, "link.not_admin"));
    return;
  }
  const needle = query?.toLowerCase();
  const found = needle
    ? places.filter((p) => p.name.toLowerCase().includes(needle))
    : places;
  if (found.length === 0) {
    await ctx.reply(tr(ctx, "link.no_match"));
    return;
  }
  if (!needle && found.length === 1) {
    await ctx.reply(await linkAsAdmin(ctx, found[0], from.id), {
      parse_mode: "HTML",
    });
    return;
  }

  const keyboard = new InlineKeyboard();
  for (const place of found.slice(0, MAX_BUTTONS)) {
    keyboard.text(place.name, `lnk:${place.id}`).row();
  }
  const text = [
    tr(ctx, "link.pick"),
    found.length > MAX_BUTTONS && tr(ctx, "link.search_hint"),
  ].filter(Boolean).join("\n\n");
  await ctx.reply(text, { parse_mode: "HTML", reply_markup: keyboard });
}

/**
 * Taps on the place buttons, one link per menu. Taps on a menu take turns, as
 * a second one can arrive while the first is still being checked.
 */
export function createLinkTapHandler(): (ctx: Context) => Promise<void> {
  const linked = new Set<string>();
  const queues = new Map<string, Promise<void>>();
  return (ctx) => {
    const menu = `${ctx.chat?.id}:${ctx.msg?.message_id}`;
    const turn = (queues.get(menu) ?? Promise.resolve()).then(async () => {
      if (linked.has(menu)) {
        await ctx.answerCallbackQuery();
        return;
      }
      await linkFromTap(ctx, () => linked.add(menu));
    });
    // A failed tap is reported to its own caller, not to the next in line.
    queues.set(menu, turn.catch(() => {}));
    return turn;
  };
}

/** The server checks whoever taps. */
async function linkFromTap(
  ctx: Context,
  onLinked: () => void,
): Promise<void> {
  const placeId = ctx.callbackQuery?.data?.split(":")[1];
  const from = ctx.from;
  if (!placeId || !from || !ctx.chat) {
    return;
  }
  let text: string;
  try {
    const place = await api.places.findById(placeId);
    if (!place) {
      await ctx.answerCallbackQuery({
        text: tr(ctx, "link.place_not_found", { placeId }),
        show_alert: true,
      });
      return;
    }
    text = await linkAsAdmin(ctx, place, from.id);
    onLinked();
  } catch (err) {
    const forbidden = err instanceof ApiError && err.code === "FORBIDDEN";
    if (!forbidden) {
      console.error("[link] linking a chat failed", err);
    }
    await ctx.answerCallbackQuery({
      text: tr(ctx, forbidden ? "link.not_admin" : "link.error"),
      show_alert: true,
    });
    return;
  }
  // Answered first: a refused edit must not leave the button spinning.
  await ctx.answerCallbackQuery();
  try {
    await editMenu(ctx, text, { parse_mode: "HTML" });
  } catch (err) {
    // The chat is already linked. Drop the buttons so another place
    // cannot be chosen, and post the result if the menu stayed put.
    console.error("[link] editing the menu failed", err);
    try {
      await ctx.editMessageReplyMarkup({
        reply_markup: { inline_keyboard: [] },
      });
    } catch (clearErr) {
      console.error("[link] clearing the place menu failed", clearErr);
    }
    await ctx.reply(text, { parse_mode: "HTML" });
  }
}

export async function handleLink(ctx: Context): Promise<void> {
  const chatId = ctx.chat?.id;
  if (!chatId) return;
  const code = extractCode(ctx.message?.text ?? ctx.channelPost?.text);
  if (!code || !CODE.test(code)) {
    await pickPlace(ctx, code);
    return;
  }

  const verified = await verifyLinkCode(code);
  if (!verified.ok) {
    await ctx.reply(tr(ctx, "link.failed", { error: verified.error }));
    return;
  }

  const place = await api.places.findById(verified.place_id);
  if (!place) {
    await ctx.reply(
      tr(ctx, "link.place_not_found", { placeId: verified.place_id }),
    );
    return;
  }

  const { label, username } = chatDetails(ctx);
  await api.places.linkTelegram(place.id, chatId, label, { username });

  await ctx.reply(
    tr(ctx, "link.success", { name: place.name, placeId: place.id }),
    { parse_mode: "HTML" },
  );
}

export async function handleUnlink(ctx: Context): Promise<void> {
  const chatId = ctx.chat?.id;
  if (!chatId) return;
  const code = extractCode(ctx.message?.text ?? ctx.channelPost?.text);
  if (!code) {
    await ctx.reply(tr(ctx, "unlink.usage"), { parse_mode: "HTML" });
    return;
  }

  const verified = await verifyLinkCode(code);
  if (!verified.ok) {
    await ctx.reply(tr(ctx, "unlink.failed", { error: verified.error }));
    return;
  }

  const place = await api.places.findById(verified.place_id);
  if (!place) {
    await ctx.reply(
      tr(ctx, "unlink.place_not_found", { placeId: verified.place_id }),
    );
    return;
  }

  const removed = await api.places.unlinkTelegram(place.id, chatId);
  await ctx.reply(
    removed
      ? tr(ctx, "unlink.success", { name: place.name })
      : tr(ctx, "unlink.not_linked", { name: place.name }),
  );
}
