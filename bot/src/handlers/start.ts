import type { Bot, Context } from "grammy";
import type { BotContext } from "@/context.ts";
import { api } from "@/api/client.ts";
import { handleAdminInvite, parseInvitePayload } from "@/handlers/admin.ts";
import { handleLogin, parseLoginPayload } from "@/handlers/login.ts";
import { buildAnnouncement } from "@/services/announce.ts";
import { canRegisterNow } from "@/services/registrationWindow.ts";
import { tr } from "@/i18n.ts";

function displayName(ctx: Context): string {
  const chat = ctx.chat;
  if (chat && "first_name" in chat && chat.first_name) {
    return chat.first_name;
  }
  if (chat && "title" in chat && chat.title) {
    return chat.title;
  }
  return "there";
}

function parseStartPayload(text: string | undefined): string | null {
  if (!text) {
    return null;
  }
  return text.split(/\s+/)[1]?.trim() || null;
}

function parseEventDeepLink(payload: string | null): string | null {
  if (!payload?.startsWith("ev_")) {
    return null;
  }
  const eventId = payload.slice(3);
  return eventId || null;
}

async function handleEventDeepLink(
  bot: Bot<BotContext>,
  ctx: Context,
  eventId: string,
): Promise<boolean> {
  const from = ctx.from;
  if (!from) {
    return false;
  }

  await api.users.findOrCreateTelegram(from.id, {
    username: from.username,
    first_name: from.first_name,
  });

  const event = await api.events.findById(eventId);
  if (!event) {
    await ctx.reply(tr(ctx, "start.event_not_found"));
    return true;
  }

  const payload = await buildAnnouncement(event, {
    chat_id: ctx.chat?.id ?? from.id,
    botUsername: bot.botInfo.username!,
  });
  const hint = event.status === "CANCELLED"
    ? tr(ctx, "registration.event_cancelled")
    : canRegisterNow(event.start_at)
    ? tr(ctx, "start.register_open")
    : tr(ctx, "start.register_closed");

  await ctx.reply(`${payload.text}\n\n<i>${hint}</i>`, {
    parse_mode: "HTML",
    reply_markup: payload.reply_markup,
    link_preview_options: { is_disabled: true },
  });
  return true;
}

export function handleStart(bot: Bot<BotContext>) {
  return async (ctx: Context): Promise<void> => {
    const payload = parseStartPayload(ctx.message?.text);
    const login = parseLoginPayload(payload);
    if (login) {
      await handleLogin(ctx, login.event_id);
      return;
    }

    const inviteToken = parseInvitePayload(payload);
    if (inviteToken) {
      await handleAdminInvite(ctx, inviteToken);
      return;
    }

    const eventId = parseEventDeepLink(payload);
    if (eventId && await handleEventDeepLink(bot, ctx, eventId)) {
      return;
    }

    // Ensure a bot-only User row exists for this Telegram identity.
    // Web magic-link login uses the same row; /link_account can still merge
    // when additional OAuth providers are re-enabled later.
    const from = ctx.from;
    if (from) {
      await api.users.findOrCreateTelegram(from.id, {
        username: from.username,
        first_name: from.first_name,
      });
    }

    const chat = ctx.chat;
    const chatId = chat?.id;
    const name = displayName(ctx);

    await ctx.reply(
      [
        tr(ctx, "start.greeting", { name }),
        "",
        tr(ctx, "start.chat_id", { chatId: String(chatId) }),
        "",
        tr(ctx, "start.commands_header"),
        tr(ctx, "start.cmd_login"),
        tr(ctx, "start.cmd_link"),
        tr(ctx, "start.cmd_unlink"),
        tr(ctx, "start.cmd_link_account"),
        tr(ctx, "start.cmd_announce"),
        tr(ctx, "start.cmd_templates"),
        tr(ctx, "start.cmd_calendar"),
        tr(ctx, "start.cmd_book"),
        tr(ctx, "start.cmd_my"),
        tr(ctx, "start.cmd_new_template"),
        tr(ctx, "start.cmd_admin"),
        tr(ctx, "start.cmd_help"),
        "",
        tr(ctx, "start.deep_link_hint", { bot: bot.botInfo.username! }),
      ].join("\n"),
      { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
    );
  };
}

export async function handleHelp(ctx: Context): Promise<void> {
  await ctx.reply(tr(ctx, "help.body"));
}
