import TgCalendarPage from "@/components/TgCalendarPage";
import { tgMessages } from "@/lib/tgMessages";

type SearchParams = {
  place?: string | string[];
  view?: string | string[];
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { place, view } = await searchParams;
  return (
    <TgCalendarPage
      placeId={typeof place === "string" ? place : null}
      view={view === "booking" || view === "my" ? view : "calendar"}
      messages={tgMessages}
    />
  );
}
