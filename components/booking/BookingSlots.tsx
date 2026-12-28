"use client";

import { useState } from "react";
import NextLink from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Box, SimpleGrid, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import { ApiError } from "@budu/api-client";
import type { DaySlots, PlayerBooking } from "@budu/api-client/web";
import { Button, Heading, Link, Loading, Text } from "@/ui/index";
import BookDrawer from "@/components/booking/BookDrawer";
import DayNav from "@/components/booking/DayNav";
import { bookingErrorKey } from "@/components/booking/errors";
import { formatRange } from "@/components/booking/format";
import type { BookingsApi } from "@/lib/api";
import { useDaySlots } from "@/lib/hooks/useDaySlots";

type Slot = DaySlots["slots"][number];

/** Choose a day, a time and a table. Used on the website and in Telegram. */
export default function BookingSlots({
  placeId,
  timezone,
  bookings,
  signInHref,
  myHref,
}: {
  placeId: string;
  timezone: string;
  /** Null for a signed-out visitor, who can look but not book. */
  bookings: BookingsApi | null;
  signInHref?: string;
  myHref: string;
}) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const today = DateTime.now().setZone(timezone).toFormat("yyyy-MM-dd");
  const [date, setDate] = useState(today);
  const { day, loadFailed, lastDate, reload } = useDaySlots(placeId, date);
  const [chosen, setChosen] = useState<Slot | null>(null);
  const [booked, setBooked] = useState<PlayerBooking | null>(null);
  const [error, setError] = useState<string | null>(null);

  const range = (r: { start_at: string; end_at: string }) =>
    formatRange(r, { timezone, locale, date });
  const dayName = (iso: string) =>
    DateTime.fromISO(iso, { zone: timezone }).toLocaleString(
      { weekday: "long", day: "numeric", month: "long" },
      { locale },
    );
  const failed = (err: unknown) => {
    const limit =
      err instanceof ApiError
        ? (err.details as { limit?: number } | undefined)?.limit
        : undefined;
    setError(t(bookingErrorKey(err), { count: limit ?? 0 }));
    setChosen(null);
    reload();
  };

  return (
    <VStack align="stretch" gap={4}>
      <DayNav
        date={date}
        today={today}
        min={today}
        max={lastDate}
        onChange={(next) => {
          setDate(next);
          setBooked(null);
          setError(null);
        }}
      />
      <Heading size="md" as="h2" _firstLetter={{ textTransform: "uppercase" }}>
        {dayName(date)}
      </Heading>

      {booked && (
        <Box
          role="status"
          borderWidth="1px"
          borderColor="green.500"
          rounded="md"
          p={3}
        >
          <Text fontWeight="medium">
            {t("booked", {
              resource: booked.resource_name,
              when: range(booked),
            })}
          </Text>
          <Link asChild fontSize="sm">
            <NextLink href={myHref} prefetch={false}>
              {t("tab_my")}
            </NextLink>
          </Link>
        </Box>
      )}
      {error && (
        <Text role="alert" color="red.500">
          {error}
        </Text>
      )}

      {loadFailed ? (
        <VStack align="start" gap={2}>
          <Text role="alert" color="red.500">
            {t("load_failed")}
          </Text>
          <Button variant="outline" onClick={() => reload()}>
            {t("retry")}
          </Button>
        </VStack>
      ) : !day ? (
        <Loading />
      ) : !day.booking_enabled ? (
        <Text>{t("closed")}</Text>
      ) : day.slots.length === 0 || day.resources.length === 0 ? (
        <Text muted>{t("no_slots")}</Text>
      ) : (
        <SimpleGrid minChildWidth="140px" gap={2}>
          {day.slots.map((slot) => {
            const free = slot.free_resource_ids.length;
            return (
              <Button
                key={slot.start_at}
                variant="outline"
                h="auto"
                py={2}
                disabled={free === 0}
                onClick={() => {
                  setBooked(null);
                  setError(null);
                  setChosen(slot);
                }}
              >
                <VStack gap={0}>
                  <span>{range(slot)}</span>
                  <Text as="span" fontSize="xs" fontWeight="normal">
                    {free === 0 ? t("taken") : t("free", { count: free })}
                  </Text>
                </VStack>
              </Button>
            );
          })}
        </SimpleGrid>
      )}

      {chosen && day && (
        <BookDrawer
          title={dayName(date)}
          time={range(chosen)}
          slot={chosen}
          resources={day.resources.filter((r) =>
            chosen.free_resource_ids.includes(r.id),
          )}
          bookings={bookings}
          signInHref={signInHref}
          onClose={() => setChosen(null)}
          onBooked={(booking) => {
            setChosen(null);
            setBooked(booking);
            reload();
          }}
          onFailed={failed}
        />
      )}
    </VStack>
  );
}
