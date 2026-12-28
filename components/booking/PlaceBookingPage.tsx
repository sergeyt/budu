"use client";

import { Box, VStack } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { Text } from "@/ui/index";
import BookingSlots from "@/components/booking/BookingSlots";
import MyPlans from "@/components/booking/MyPlans";
import PageBar from "@/components/PageBar";
import PlaceTabs from "@/components/PlaceTabs";
import SettingsLink from "@/components/SettingsLink";
import { api } from "@/lib/api";
import type { CalendarDayBoundaries } from "@/lib/bookingWeek";
import { placeTabHrefs } from "@/lib/placeTabs";

const eventHref = (event: { id: string; place_id: string }) =>
  `/places/${event.place_id}/calendar?event=${event.id}`;

/** Booking and "my bookings" of a place on the website. */
export default function PlaceBookingPage({
  place,
  tab,
  signedIn,
  signInHref,
  adminHref,
  dayBoundaries,
}: {
  place: {
    id: string;
    name: string;
    timezone: string;
    booking_enabled: boolean;
  };
  tab: "booking" | "my";
  signedIn: boolean;
  signInHref: string;
  adminHref?: string;
  dayBoundaries?: CalendarDayBoundaries;
}) {
  const t = useTranslations("common");
  const hrefs = placeTabHrefs(place, signedIn);
  return (
    <Box
      as="main"
      id="main"
      w="full"
      maxW={tab === "booking" ? "4xl" : undefined}
      mx="auto"
    >
      <PageBar crumbs={[{ label: t("home"), href: "/" }]} title={place.name}>
        <Text fontSize="sm" muted>
          {place.timezone}
        </Text>
        <SettingsLink />
      </PageBar>
      <VStack align="stretch" gap={4} px={4} py={3}>
        <PlaceTabs hrefs={hrefs} current={tab} adminHref={adminHref} />
        {tab === "booking" ? (
          <BookingSlots
            placeId={place.id}
            timezone={place.timezone}
            bookings={signedIn ? api.bookings : null}
            signInHref={signInHref}
            myHref={`/places/${place.id}/my`}
          />
        ) : (
          <MyPlans
            bookings={api.bookings}
            eventHref={eventHref}
            place={place}
            signInHref={signInHref}
            dayBoundaries={dayBoundaries}
          />
        )}
      </VStack>
    </Box>
  );
}
