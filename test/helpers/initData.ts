import { createHmac } from "node:crypto";

/** Sign Mini App initData the way Telegram does. */
export function signInitData(
  botToken: string,
  user: { id: number; first_name: string; language_code?: string },
  authDate = Math.floor(Date.now() / 1000),
): string {
  const fields: Record<string, string> = {
    auth_date: String(authDate),
    query_id: "test-query",
    user: JSON.stringify(user),
  };
  const checkString = Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");
  const key = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", key).update(checkString).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}
