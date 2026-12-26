import { redirect } from "next/navigation";
import TgEventPage from "@/components/TgEventPage";
import { tgMessages } from "@/lib/tgMessages";

type SearchParams = { tgWebAppStartParam?: string | string[] };

/**
 * Entry point for `t.me/<bot>/<app>?startapp=<eventId>` links. Renders in
 * place rather than redirecting so Telegram's initData in the URL hash stays.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { tgWebAppStartParam: eventId } = await searchParams;
  if (typeof eventId !== "string" || !/^[\w-]+$/.test(eventId)) {
    redirect("/");
  }
  return <TgEventPage eventId={eventId} messages={tgMessages} />;
}
