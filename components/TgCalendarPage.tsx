"use client";

import { useEffect, useMemo, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Badge, Box, HStack, NativeSelect, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import BookingSlots from "@/components/booking/BookingSlots";
import MyPlans from "@/components/booking/MyPlans";
import PlaceTabs from "@/components/PlaceTabs";
import TgShell, {
  errorKey,
  TgError,
  type TgMessages,
  useInitData,
} from "@/components/TgShell";
import { createTgApi, type TgCalendarState } from "@/lib/api";
import type { PlaceTab } from "@/lib/placeTabs";
import { Card, Heading, Loading, Text } from "@/ui/index";

export default function TgCalendarPage({
  placeId,
  view,
  messages,
}: {
  placeId: string | null;
  view: PlaceTab;
  messages: TgMessages;
}) {
  return (
    <TgShell messages={messages}>
      <TgCalendar key={placeId} placeId={placeId} view={view} />
    </TgShell>
  );
}

const viewHref = (placeId: string, view: PlaceTab) =>
  `/tg/calendar?place=${encodeURIComponent(placeId)}${view === "calendar" ? "" : `&view=${view}`}`;

const eventHref = (event: { id: string }) => `/tg/events/${event.id}`;

function TgCalendar({
  placeId,
  view,
}: {
  placeId: string | null;
  view: PlaceTab;
}) {
  const t = useTranslations("mini_app");
  const tb = useTranslations("booking");
  const locale = useLocale();
  const router = useRouter();
  const { initData, missing } = useInitData();
  const [state, setState] = useState<TgCalendarState | null>(null);
  const [error, setError] = useState<string | null>(missing);
  const bookings = useMemo(() => createTgApi(initData).bookings, [initData]);

  useEffect(() => {
    if (!initData) {
      return;
    }
    let left = false;
    createTgApi(initData)
      .calendar(placeId)
      .then(
        (next) => {
          if (!left) {
            setState(next);
          }
        },
        (err) => {
          if (!left) {
            setError(t(errorKey(err, "calendar_failed")));
          }
        },
      );
    return () => {
      left = true;
    };
  }, [initData, placeId, t]);

  if (!state) {
    return error ? <TgError>{error}</TgError> : <Loading />;
  }

  const { places, place, events } = state;
  const days = new Map<string, { at: DateTime; event: (typeof events)[0] }[]>();
  for (const event of events) {
    const at = DateTime.fromISO(event.start_at, { zone: place?.timezone });
    const day = at
      .setLocale(locale)
      .toLocaleString({ weekday: "long", day: "numeric", month: "long" });
    days.set(day, [...(days.get(day) ?? []), { at, event }]);
  }

  return (
    <Box p={4} maxW="md" mx="auto">
      <VStack align="stretch" gap={4}>
        <Heading as="h1" size="md">
          {place && places.length === 1 ? place.name : tb(`tab_${view}`)}
        </Heading>
        {place && places.length > 1 && (
          <NativeSelect.Root>
            <NativeSelect.Field
              aria-label={t("place")}
              value={place.id}
              onChange={(e) => router.replace(viewHref(e.target.value, view))}
            >
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        )}
        {place && (
          <PlaceTabs
            current={view}
            hrefs={{
              calendar: viewHref(place.id, "calendar"),
              ...(place.booking_enabled && {
                booking: viewHref(place.id, "booking"),
              }),
              my: viewHref(place.id, "my"),
            }}
          />
        )}
        {place && view === "booking" && (
          <BookingSlots
            placeId={place.id}
            timezone={place.timezone}
            bookings={bookings}
            myHref={viewHref(place.id, "my")}
          />
        )}
        {view === "my" && <MyPlans bookings={bookings} eventHref={eventHref} />}
        {view === "calendar" && events.length === 0 && (
          <Text muted>{t("no_events")}</Text>
        )}
        {(view === "calendar" ? [...days] : []).map(([day, items]) => (
          <VStack key={day} as="section" align="stretch" gap={2}>
            <Heading
              as="h2"
              size="sm"
              _firstLetter={{ textTransform: "uppercase" }}
            >
              {day}
            </Heading>
            {items.map(({ at, event }) => (
              <Card.Root key={event.id} asChild p={3}>
                <NextLink
                  href={`/tg/events/${event.id}`}
                  prefetch={false}
                  data-testid="tg-calendar-event"
                >
                  <HStack gap={3}>
                    <Text fontWeight="semibold">{at.toFormat("HH:mm")}</Text>
                    <Text flex={1} minW={0} wordBreak="break-word">
                      {event.title}
                    </Text>
                    {event.status === "CANCELLED" && (
                      <Badge colorPalette="red">{t("cancelled_badge")}</Badge>
                    )}
                  </HStack>
                </NextLink>
              </Card.Root>
            ))}
          </VStack>
        ))}
      </VStack>
    </Box>
  );
}
