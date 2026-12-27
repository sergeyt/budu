import { verifyTelegramInitData } from "@/lib/telegramInitData";
import { findOrCreateTelegramUser } from "@/lib/bot/users";
import { errors } from "@/lib/error";

const HEADER = "x-telegram-init-data";

export function requireTelegramInitData(req: Request) {
  const initData = req.headers.get(HEADER);
  if (!initData) {
    throw errors.unauthorized();
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw errors.botApiNotConfigured();
  }
  const verified = verifyTelegramInitData(initData, token);
  if (!verified) {
    throw errors.unauthorized();
  }
  return verified;
}

/** Id of the Budu user behind verified initData, created on first use. */
export async function requireTelegramUser(req: Request): Promise<string> {
  const { user } = requireTelegramInitData(req);
  if (!user) {
    throw errors.unauthorized();
  }
  const { id } = await findOrCreateTelegramUser({
    telegram_user_id: user.id,
    username: user.username,
    first_name: user.first_name,
  });
  return id;
}

export { HEADER as TELEGRAM_INIT_DATA_HEADER };
