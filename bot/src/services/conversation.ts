import type { BotConversation } from "@/context.ts";
import { tr } from "@/i18n.ts";

/** Next text message; null when the user sent a command, which cancels. */
export async function readText(
  conversation: BotConversation,
): Promise<string | null> {
  const next = await conversation.waitFor("message:text", { next: true });
  if (next.message?.text?.startsWith("/")) {
    await next.reply(tr(next, "wizard.cancelled"));
    return null;
  }
  return next.message?.text?.trim() ?? null;
}
