import { Box } from "@chakra-ui/react";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { adminPlaceCalendarHref } from "@/lib/api-auth";
import { auth } from "@/lib/auth";
import { telegramChatUrl } from "@/lib/chatLinks";
import { prisma } from "@/lib/prisma";
import { placeTabHrefs } from "@/lib/placeTabs";
import { parseEventId } from "@/lib/signInReturn";
import PlacePicker from "@/components/PlacePicker";
import PlaceTabs from "@/components/PlaceTabs";
import RegisterPanel from "@/components/RegisterPanel";
import SignIn from "@/components/SignIn";
import HomePromo from "@/components/HomePromo";
import NarrowShell from "@/components/NarrowShell";
import type { User, WorldEvent } from "@/types/model";

type SearchParams = {
  place?: string;
  loginError?: string;
  /** Event to return to after sign-in. */
  event?: string;
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const t = await getTranslations("place_picker");
  const session = await auth();
  const user = session?.user;
  const params = await searchParams;
  const returnEventId = parseEventId(params.event);
  if (user?.id && returnEventId) {
    const event = await prisma.event.findUnique({
      where: { id: returnEventId },
      select: { place_id: true },
    });
    if (event) {
      redirect(`/places/${event.place_id}/calendar?event=${returnEventId}`);
    }
    // `signInHref` of a place puts the place's id here.
    const place = await prisma.place.findUnique({
      where: { id: returnEventId },
      select: { id: true },
    });
    if (place) {
      redirect(`/places/${place.id}/booking`);
    }
  }
  const rows = await prisma.place.findMany({
    where: { archived_at: null },
    orderBy: { name: "asc" },
    include: {
      channels: {
        where: { type: "TELEGRAM" },
        orderBy: { created_at: "asc" },
        select: { label: true, meta: true },
      },
    },
  });
  // Only public chats reach the browser, without their ids.
  const places = rows.map(({ channels, ...row }) => ({
    ...row,
    chats: channels.flatMap(({ label, meta }) => {
      const url = telegramChatUrl(meta);
      return url ? [{ name: label ?? url, url }] : [];
    }),
  }));
  const placeId = params.place ?? places[0]?.id;
  const place = placeId
    ? await prisma.place.findUnique({
        where: { id: placeId, archived_at: null },
      })
    : null;
  const adminHref =
    user?.id && place
      ? await adminPlaceCalendarHref(user.id, place.id)
      : undefined;
  const upcomingEvent = place
    ? await prisma.event.findFirst({
        where: {
          place_id: place.id,
          start_at: { gt: new Date() },
          status: "SCHEDULED",
        },
        orderBy: { start_at: "asc" },
        include: { regs: true },
      })
    : null;

  const renderContent = () => {
    if (!user?.id) {
      return (
        <Box p={4}>
          <SignIn loginError={params.loginError} eventId={returnEventId} />
        </Box>
      );
    }
    if (!place) {
      return <Box p={4}>{t("select")}</Box>;
    }
    return (
      <Box p={4}>
        <RegisterPanel
          event={upcomingEvent as WorldEvent}
          user={user as User}
          place={place}
        />
      </Box>
    );
  };

  return (
    <NarrowShell>
      <Box w="full" as="main" id="main" display="grid" gap={4} bg="bg.page">
        <HomePromo />
        {user?.id && (
          <Box px={4}>
            <PlacePicker places={places} currentId={place?.id ?? ""} />
            {place && (
              <Box pt={2}>
                <PlaceTabs
                  hrefs={placeTabHrefs(place, true)}
                  adminHref={adminHref}
                />
              </Box>
            )}
          </Box>
        )}
        {renderContent()}
      </Box>
    </NarrowShell>
  );
}
