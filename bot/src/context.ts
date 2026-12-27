import type { Context, SessionFlavor } from "grammy";
import type { Conversation, ConversationFlavor } from "@grammyjs/conversations";

export type SessionData = Record<string, never>;

export type BotContext = ConversationFlavor<
  Context & SessionFlavor<SessionData>
>;

/** Context inside a conversation, which gets none of the outer plugins. */
export type BotConversation = Conversation<BotContext, Context>;
