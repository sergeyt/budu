import { errorMiddleware } from "@/lib/error";
import { requireTelegramInitData } from "@/lib/tg-api-auth";
import { loadTgCalendar } from "@/lib/tgCalendar";

/** Mini App: upcoming events of `?place=`, or of the first place. */
export const GET = errorMiddleware(async (req) => {
  const { user } = requireTelegramInitData(req);
  return await loadTgCalendar(
    user?.id,
    new URL(req.url).searchParams.get("place"),
  );
});
