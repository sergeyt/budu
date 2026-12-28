/** Address of a linked public chat; private chats have none. */
export function telegramChatUrl(meta: unknown): string | null {
  const username = (meta as { username?: unknown } | null)?.username;
  return typeof username === "string" ? `https://t.me/${username}` : null;
}
