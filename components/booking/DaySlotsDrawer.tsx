"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CloseButton, Drawer, SimpleGrid, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import { ApiError } from "@budu/api-client";
import type { DaySlots } from "@budu/api-client/web";
import { Button, Loading, Text } from "@/ui/index";
import BookDrawer from "@/components/booking/BookDrawer";
import { bookingErrorKey } from "@/components/booking/errors";
import { formatRange } from "@/components/booking/format";
import type { BookingsApi } from "@/lib/api";
import { useDaySlots } from "@/lib/hooks/useDaySlots";

type Slot = DaySlots["slots"][number];

/** Pick a time on one day, then the usual book drawer. */
export default function DaySlotsDrawer({
  placeId,
  timezone,
  date,
  bookings,
  signInHref,
  onClose,
  onBooked,
}: {
  placeId: string;
  timezone: string;
  /** "YYYY-MM-DD" at the place. */
  date: string;
  bookings: BookingsApi | null;
  signInHref?: string;
  onClose: () => void;
  onBooked?: () => void;
}) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const { day, loadFailed, reload } = useDaySlots(placeId, date);
  const [chosen, setChosen] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dayName = DateTime.fromISO(date, { zone: timezone }).toLocaleString(
    { weekday: "long", day: "numeric", month: "long" },
    { locale },
  );
  const range = (r: { start_at: string; end_at: string }) =>
    formatRange(r, { timezone, locale, date });

  const failed = (err: unknown) => {
    const limit =
      err instanceof ApiError
        ? (err.details as { limit?: number } | undefined)?.limit
        : undefined;
    setError(t(bookingErrorKey(err), { count: limit ?? 0 }));
    setChosen(null);
    reload();
  };

  if (chosen && day) {
    return (
      <BookDrawer
        title={dayName}
        time={range(chosen)}
        slot={chosen}
        resources={day.resources.filter((r) =>
          chosen.free_resource_ids.includes(r.id),
        )}
        bookings={bookings}
        signInHref={signInHref}
        onClose={() => setChosen(null)}
        onBooked={() => {
          setChosen(null);
          onBooked?.();
          onClose();
        }}
        onFailed={failed}
      />
    );
  }

  return (
    <Drawer.Root
      open
      onOpenChange={(e) => {
        if (!e.open) {
          onClose();
        }
      }}
      placement="bottom"
    >
      <Drawer.Backdrop />
      <Drawer.Positioner>
        <Drawer.Content maxH="85dvh">
          <Drawer.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Drawer.CloseTrigger>
          <Drawer.Header>
            <Drawer.Title _firstLetter={{ textTransform: "uppercase" }}>
              {dayName}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body pb={6} overflowY="auto">
            {error && (
              <Text role="alert" color="red.500" mb={2}>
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
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
