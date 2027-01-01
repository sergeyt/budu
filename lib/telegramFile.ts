import { errors } from "@/lib/error";

const API_BASE = "https://api.telegram.org";

type GetFileResult =
  { ok: true; result: { file_path?: string } } | { ok: false };

/**
 * Stream a file the bot already has, without writing it to disk.
 * The bot token stays in the outbound request and never in the response.
 */
export async function openTelegramFile(fileId: string): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw errors.notFound();
  }
  const metaRes = await fetch(`${API_BASE}/bot${token}/getFile`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ file_id: fileId }),
  });
  const meta = (await metaRes.json()) as GetFileResult;
  const filePath = meta.ok ? meta.result.file_path : undefined;
  if (!filePath) {
    throw errors.notFound();
  }
  const fileRes = await fetch(`${API_BASE}/file/bot${token}/${filePath}`);
  if (!fileRes.ok || !fileRes.body) {
    throw errors.notFound();
  }
  const contentType = fileRes.headers.get("content-type") ?? "image/jpeg";
  return new Response(fileRes.body, {
    status: 200,
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=3600",
    },
  });
}
