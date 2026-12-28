import { Bot, type BotConfig, session } from "grammy";
import { loadConfig } from "@/config.ts";
import type { BotContext } from "@/context.ts";
import { handleHelp, handleStart } from "@/handlers/start.ts";
import {
  createLinkTapHandler,
  handleLink,
  handleUnlink,
} from "@/handlers/link.ts";
import { handleLinkAccount } from "@/handlers/linkAccount.ts";
import { handleLogin } from "@/handlers/login.ts";
import { handleAnnounceNext } from "@/handlers/announce.ts";
import { handleCallbackQuery } from "@/handlers/registration.ts";
import { handleTemplates } from "@/handlers/templates.ts";
import { handleCalendar } from "@/handlers/calendar.ts";
import { registerAdminMenu } from "@/handlers/admin.ts";
import { registerBooking } from "@/handlers/booking.ts";
import { registerTemplateWizard } from "@/handlers/templateWizard.ts";
import { commandDescriptions, type Locale } from "@/i18n.ts";

export function createBot(config?: BotConfig<BotContext>): Bot<BotContext> {
  const bot = new Bot<BotContext>(loadConfig().TELEGRAM_BOT_TOKEN, config);

  bot.use(session({ initial: () => ({}) }));
  registerTemplateWizard(bot);
  registerAdminMenu(bot);
  registerBooking(bot);

  bot.catch((err) => {
    console.error("[bot] unhandled error in handler", {
      updateId: err.ctx.update.update_id,
      err: err.error,
    });
    try {
      const Sentry = globalThis as {
        Sentry?: { captureException: (e: unknown) => void };
      };
      Sentry.Sentry?.captureException(err.error);
    } catch {
      // Sentry optional
    }
  });

  bot.command("start", handleStart(bot));
  bot.command("help", handleHelp);
  bot.command("login", (ctx) => handleLogin(ctx));
  bot.command("link", handleLink);
  bot.command("unlink", handleUnlink);
  bot.command("link_account", handleLinkAccount);
  bot.command("announce_next", handleAnnounceNext(bot));
  bot.command("templates", handleTemplates);
  bot.command("calendar", handleCalendar);

  bot.callbackQuery(/^lnk:/, createLinkTapHandler());
  bot.on("callback_query:data", handleCallbackQuery(bot));

  return bot;
}

/**
 * Publish command suggestions to Telegram so they show up in the in-app
 * menu / `/` autocomplete. Safe to call repeatedly.
 */
export async function publishCommands(bot: Bot<BotContext>): Promise<void> {
  const locales: Locale[] = ["ru", "en"];
  for (const locale of locales) {
    const c = commandDescriptions(locale);
    await bot.api.setMyCommands([
      { command: "start", description: c.start },
      { command: "help", description: c.help },
      { command: "login", description: c.login },
      { command: "link", description: c.link },
      { command: "unlink", description: c.unlink },
      { command: "link_account", description: c.link_account },
      { command: "announce_next", description: c.announce_next },
      { command: "templates", description: c.templates },
      { command: "calendar", description: c.calendar },
      { command: "book", description: c.book },
      { command: "my", description: c.my },
      { command: "new_template", description: c.new_template },
      { command: "admin", description: c.admin },
    ], { language_code: locale });
  }
  const c = commandDescriptions("ru");
  await bot.api.setMyCommands([
    { command: "start", description: c.start },
    { command: "help", description: c.help },
    { command: "login", description: c.login },
    { command: "link", description: c.link },
    { command: "unlink", description: c.unlink },
    { command: "link_account", description: c.link_account },
    { command: "announce_next", description: c.announce_next },
    { command: "templates", description: c.templates },
    { command: "calendar", description: c.calendar },
    { command: "book", description: c.book },
    { command: "my", description: c.my },
    { command: "new_template", description: c.new_template },
    { command: "admin", description: c.admin },
  ]);
}
