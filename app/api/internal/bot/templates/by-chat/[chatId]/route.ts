import { listTemplatesForChat } from "@/lib/bot/templates";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

type Params = { chatId?: string };

export const GET = botRoute<Params>(async (_req, ctx) => {
  const { chatId } = await ctx.params;
  if (!chatId) {
    throw errors.missingParam("chatId");
  }
  const id = Number(chatId);
  if (!Number.isFinite(id)) {
    throw errors.invalidPayload("chatId", { chat_id: chatId });
  }
  return await listTemplatesForChat(id);
});
