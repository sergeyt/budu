"use client";

import type { ComponentProps } from "react";
import { useTranslations } from "next-intl";
import { Box } from "@chakra-ui/react";
import { Text } from "@/ui/index";
import PageBar from "@/components/PageBar";
import PlaceTabs from "@/components/PlaceTabs";
import SettingsLink from "@/components/SettingsLink";
import PlayerPlaceCalendar from "@/components/calendar/PlayerPlaceCalendar";
import { api } from "@/lib/api";
import type { CalendarDayBoundaries } from "@/lib/bookingWeek";

type PlaceInfo = { id: string; name: string; timezone: string };

export default function PublicCalendarClient({
  placeId,
  initialPlace,
  tabs,
  bookingEnabled,
  signedIn,
  signInHref,
  adminHref,
  dayBoundaries,
}: {
  placeId: string;
  initialPlace: PlaceInfo;
  tabs: ComponentProps<typeof PlaceTabs>["hrefs"];
  bookingEnabled: boolean;
  signedIn: boolean;
  signInHref: string;
  adminHref?: string;
  dayBoundaries?: CalendarDayBoundaries;
}) {
  const tc = useTranslations("common");
  const myHref = tabs.my;

  return (
    <Box as="main" id="main" w="full">
      <PageBar
        crumbs={[{ label: tc("home"), href: "/" }]}
        title={initialPlace.name}
      >
        <Text fontSize="sm" muted>
          {initialPlace.timezone}
        </Text>
        <SettingsLink />
      </PageBar>
      <Box px={{ base: 2, md: 4 }} py={3}>
        <Box mb={2}>
          <PlaceTabs hrefs={tabs} current="calendar" adminHref={adminHref} />
        </Box>
        <PlayerPlaceCalendar
          placeId={placeId}
          initialPlace={initialPlace}
          bookingEnabled={bookingEnabled}
          bookings={signedIn ? api.bookings : null}
          signInHref={signInHref}
          myHref={myHref}
          initialDayBoundaries={dayBoundaries}
        />
      </Box>
    </Box>
  );
}
