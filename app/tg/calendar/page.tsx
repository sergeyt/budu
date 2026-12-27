import TgCalendarPage from "@/components/TgCalendarPage";
import { tgMessages } from "@/lib/tgMessages";

type SearchParams = { place?: string | string[] };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { place } = await searchParams;
  return (
    <TgCalendarPage
      placeId={typeof place === "string" ? place : null}
      messages={tgMessages}
    />
  );
}
