import { z } from "zod";
import { acceptAdminInvite } from "@/lib/bot/adminInvites";
import { botRoute } from "@/lib/bot-api-route";
import { errors } from "@/lib/error";

const Body = z.object({
  token: z.string().min(1).max(64),
  telegramUserId: z.number().int().positive(),
  username: z.string().optional(),
  firstName: z.string().optional(),
});

export const POST = botRoute(async (req) => {
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("admin invite", parsed.error.flatten());
  }
  return await acceptAdminInvite(parsed.data);
});
