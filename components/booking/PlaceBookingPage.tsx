"use client";

import { Box, HStack, VStack } from "@chakra-ui/react";
import { Heading, Text } from "@/ui/index";
import BookingSlots from "@/components/booking/BookingSlots";
import MyPlans from "@/components/booking/MyPlans";
import PlaceTabs from "@/components/PlaceTabs";
import SettingsLink from "@/components/SettingsLink";
import { api } from "@/lib/api";
import { placeTabHrefs } from "@/lib/placeTabs";

const eventHref = (event: { id: string; place_id: string }) =>
  `/places/${event.place_id}/calendar?event=${event.id}`;

/** Booking and "my bookings" of a place on the website. */
export default function PlaceBookingPage({
  place,
  tab,
  signedIn,
  signInHref,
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
}) {
  const hrefs = placeTabHrefs(place, signedIn);
  return (
    <Box as="main" id="main" w="full" maxW="4xl" mx="auto" px={4} py={3}>
      <VStack align="stretch" gap={4}>
        <HStack justify="space-between">
          <Heading size="lg" as="h1">
            {place.name}
          </Heading>
          <HStack>
            <Text fontSize="sm" muted>
              {place.timezone}
            </Text>
            <SettingsLink />
          </HStack>
        </HStack>
        <PlaceTabs hrefs={hrefs} current={tab} />
        {tab === "booking" ? (
          <BookingSlots
            placeId={place.id}
            timezone={place.timezone}
            bookings={signedIn ? api.bookings : null}
            signInHref={signInHref}
            myHref={`/places/${place.id}/my`}
          />
        ) : (
          <MyPlans bookings={api.bookings} eventHref={eventHref} />
        )}
      </VStack>
    </Box>
  );
}
