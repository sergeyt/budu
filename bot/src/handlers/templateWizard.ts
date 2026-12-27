import { type Bot, type Context, InlineKeyboard } from "grammy";
import { conversations, createConversation } from "@grammyjs/conversations";
import { api, type BotPlace } from "@/api/client.ts";
import type { BotContext, BotConversation } from "@/context.ts";
import { type Locale, localeFrom, t, tr } from "@/i18n.ts";
import { readText } from "@/services/conversation.ts";
import {
  EVERY_DAY,
  formatDays,
  toggleDays,
  weekdayLabels,
} from "@/services/days.ts";

function daysKeyboard(selected: number[], locale: Locale): InlineKeyboard {
  const labels = weekdayLabels(locale);
  const mark = (on: boolean, text: string) => (on ? `✅ ${text}` : text);
  const keyboard = new InlineKeyboard();
  for (const day of EVERY_DAY) {
    keyboard.text(
      mark(selected.includes(day), labels[day - 1]),
      `day:${day}`,
    );
    if (day === 4) {
      keyboard.row();
    }
  }
  return keyboard
    .row()
    .text(
      mark(selected.length === EVERY_DAY.length, t(locale, "days.every")),
      "day:all",
    )
    .text(t(locale, "wizard.days_done"), "day:done");
}

/** Let the user tap weekdays on and off; null when cancelled. */
async function readDays(
  conversation: BotConversation,
  ctx: Context,
): Promise<number[] | null> {
  const locale = localeFrom(ctx);
  let selected: number[] = [];
  await ctx.reply(t(locale, "wizard.days_prompt"), {
    reply_markup: daysKeyboard(selected, locale),
  });

  while (true) {
    const next = await conversation.waitUntil(
      (c) =>
        c.message?.text !== undefined ||
        !!c.callbackQuery?.data?.startsWith("day:"),
      { next: true },
    );
    const text = next.message?.text;
    if (text !== undefined) {
      if (text.startsWith("/")) {
        await next.reply(t(locale, "wizard.cancelled"));
        return null;
      }
      await next.reply(t(locale, "wizard.days_use_buttons"));
      continue;
    }

    const tapped = next.callbackQuery?.data?.slice("day:".length) ?? "";
    if (tapped === "done") {
      if (selected.length === 0) {
        await next.answerCallbackQuery({
          text: t(locale, "wizard.days_required"),
          show_alert: true,
        });
        continue;
      }
      await next.answerCallbackQuery();
      await next.editMessageText(
        t(locale, "wizard.days_chosen", { days: formatDays(selected, locale) }),
      );
      return selected;
    }
    selected = toggleDays(selected, tapped);
    await next.answerCallbackQuery();
    await next.editMessageReplyMarkup({
      reply_markup: daysKeyboard(selected, locale),
    });
  }
}

async function newTemplateConversation(
  conversation: BotConversation,
  ctx: Context,
): Promise<void> {
  if (ctx.chat?.type !== "private") {
    await ctx.reply(tr(ctx, "wizard.dm_only"));
    return;
  }
  const from = ctx.from;
  if (!from) {
    return;
  }

  await conversation.external(() =>
    api.users.findOrCreateTelegram(from.id, {
      username: from.username,
      first_name: from.first_name,
    })
  );

  const places = await conversation.external(() =>
    api.admin.listPlaces(from.id)
  );
  if (places.length === 0) {
    await ctx.reply(tr(ctx, "wizard.no_places"));
    return;
  }

  const lines = places.map((p: BotPlace, i: number) => `${i + 1}. ${p.name}`);
  await ctx.reply(`${tr(ctx, "wizard.pick_place")}\n\n${lines.join("\n")}`);

  const pickRaw = await readText(conversation);
  if (pickRaw === null) {
    return;
  }
  const pick = Number(pickRaw);
  if (!Number.isInteger(pick) || pick < 1 || pick > places.length) {
    await ctx.reply(tr(ctx, "wizard.invalid_pick"));
    return;
  }
  const place = places[pick - 1];

  await ctx.reply(tr(ctx, "wizard.title_prompt"));
  const title = await readText(conversation);
  if (title === null) {
    return;
  }
  if (!title) {
    await ctx.reply(tr(ctx, "wizard.title_required"));
    return;
  }

  const daysOfWeek = await readDays(conversation, ctx);
  if (daysOfWeek === null) {
    return;
  }

  await ctx.reply(tr(ctx, "wizard.time_prompt"));
  const localTime = await readText(conversation);
  if (localTime === null) {
    return;
  }
  if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(localTime)) {
    await ctx.reply(tr(ctx, "wizard.time_invalid"));
    return;
  }

  await ctx.reply(tr(ctx, "wizard.capacity_prompt"));
  const capRaw = await readText(conversation);
  if (capRaw === null) {
    return;
  }
  let capacity: number | null = null;
  if (capRaw !== "-") {
    const n = Number(capRaw);
    if (!Number.isInteger(n) || n < 0) {
      await ctx.reply(tr(ctx, "wizard.capacity_invalid"));
      return;
    }
    capacity = n;
  }

  await ctx.reply(tr(ctx, "wizard.description_prompt"));
  const description = await readText(conversation);
  if (description === null) {
    return;
  }

  const created = await conversation.external(() =>
    api.admin.createTemplate(place.id, from.id, {
      title,
      description: description === "-" ? null : description,
      days_of_week: daysOfWeek,
      local_time: localTime,
      capacity,
      duration_minutes: 60,
      announce_offset_minutes: 1440,
    })
  );

  await ctx.reply(
    tr(ctx, "wizard.created", { title: created.title, place: place.name }),
    { parse_mode: "HTML" },
  );
}

export function registerTemplateWizard(bot: Bot<BotContext>): void {
  bot.use(conversations());
  bot.use(createConversation(newTemplateConversation, "new_template"));
  bot.command("new_template", async (ctx) => {
    // A second conversation cannot start while another is waiting.
    await ctx.conversation.exitAll();
    await ctx.conversation.enter("new_template");
  });
}
