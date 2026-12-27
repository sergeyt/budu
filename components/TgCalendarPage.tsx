"use client";

import { useEffect, useState } from "react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Badge, Box, HStack, NativeSelect, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import TgShell, {
  errorKey,
  TgError,
  type TgMessages,
  useInitData,
} from "@/components/TgShell";
import { createTgApi, type TgCalendarState } from "@/lib/api";
import { Card, Heading, Loading, Text } from "@/ui/index";

export default function TgCalendarPage({
  placeId,
  messages,
}: {
  placeId: string | null;
  messages: TgMessages;
}) {
  return (
    <TgShell messages={messages}>
      <TgCalendar key={placeId} placeId={placeId} />
    </TgShell>
  );
}

function TgCalendar({ placeId }: { placeId: string | null }) {
  const t = useTranslations("mini_app");
  const locale = useLocale();
  const router = useRouter();
  const { initData, missing } = useInitData();
  const [state, setState] = useState<TgCalendarState | null>(null);
  const [error, setError] = useState<string | null>(missing);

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
          {place && places.length === 1 ? place.name : t("calendar")}
        </Heading>
        {place && places.length > 1 && (
          <NativeSelect.Root>
            <NativeSelect.Field
              aria-label={t("place")}
              value={place.id}
              onChange={(e) =>
                router.replace(
                  `/tg/calendar?place=${encodeURIComponent(e.target.value)}`,
                )
              }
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
        {events.length === 0 && <Text muted>{t("no_events")}</Text>}
        {[...days].map(([day, items]) => (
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
