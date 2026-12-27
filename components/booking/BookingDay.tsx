"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Badge, Box, HStack, SimpleGrid, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import type {
  PlaceBookings,
  StaffBooking,
  WebResource,
} from "@budu/api-client/web";
import { Button, Card, Heading, Input, Link, Text } from "@/ui/index";
import CancelBookingDrawer from "@/components/booking/CancelBookingDrawer";
import ReserveDrawer, {
  type ReserveDraft,
} from "@/components/booking/ReserveDrawer";
import { formatRange } from "@/components/booking/format";
import { toDateTimeInput } from "@/lib/format";

type Range = { start_at: string; end_at: string };

/** ISO strings of the same (UTC) format compare as times. */
const overlap = (a: Range, b: Range) =>
  a.start_at < b.end_at && a.end_at > b.start_at;

const TYPE_COLOR = { PLAYER: "blue", STAFF: "green", BLOCK: "gray" } as const;

export default function BookingDay({
  placeId,
  timezone,
  date,
  today,
  resources,
  bookings,
  events,
  slots,
}: PlaceBookings & {
  placeId: string;
  timezone: string;
  /** "YYYY-MM-DD" at the place. */
  date: string;
  today: string;
  resources: WebResource[];
  /** The day's bookable times that aren't over yet. */
  slots: Range[];
}) {
  const t = useTranslations("booking_admin");
  const locale = useLocale();
  const router = useRouter();
  const [reserving, setReserving] = useState<ReserveDraft | null>(null);
  const [cancelling, setCancelling] = useState<StaffBooking | null>(null);

  if (resources.length === 0) {
    return (
      <Card.Root p={4}>
        <Text mb={2}>{t("setup_tables")}</Text>
        <Link href={`/admin/places/${placeId}/booking/settings`}>
          {t("setup_open")}
        </Link>
      </Card.Root>
    );
  }

  const day = DateTime.fromISO(date, { zone: timezone });
  const range = (r: Range) => formatRange(r, { timezone, locale, date });
  const goTo = (next: string) => router.push(`?date=${next}`);
  const shift = (days: number) =>
    goTo(day.plus({ days }).toFormat("yyyy-MM-dd"));

  const active = resources.filter((r) => r.active);
  const shown = resources.filter(
    (r) => r.active || bookings.some((b) => b.resource_id === r.id),
  );
  const freeSlots = (resourceId: string) =>
    slots.filter(
      (slot) =>
        !events.some((e) => overlap(e, slot)) &&
        !bookings.some((b) => b.resource_id === resourceId && overlap(b, slot)),
    );

  const startReserving = (slot?: Range, resourceId?: string) =>
    setReserving({
      type: "STAFF",
      resource_ids: resourceId ? [resourceId] : [],
      start_at: slot ? toDateTimeInput(slot.start_at, timezone) : "",
      end_at: slot ? toDateTimeInput(slot.end_at, timezone) : "",
      note: "",
    });

  return (
    <VStack align="stretch" gap={4}>
      <HStack justify="space-between" wrap="wrap" gap={2}>
        <HStack gap={2} wrap="wrap">
          <Button
            variant="outline"
            aria-label={t("previous_day")}
            onClick={() => shift(-1)}
          >
            ←
          </Button>
          <Input
            type="date"
            w="auto"
            aria-label={t("day")}
            value={date}
            onChange={(e) => e.target.value && goTo(e.target.value)}
          />
          <Button
            variant="outline"
            aria-label={t("next_day")}
            onClick={() => shift(1)}
          >
            →
          </Button>
          {date !== today && (
            <Button variant="ghost" onClick={() => goTo(today)}>
              {t("today")}
            </Button>
          )}
        </HStack>
        <Button onClick={() => startReserving()}>{t("add")}</Button>
      </HStack>

      <Heading size="md" as="h2">
        {day.toLocaleString(
          { weekday: "long", day: "numeric", month: "long" },
          { locale },
        )}
      </Heading>

      {events.map((event) => {
        const clashes = bookings.filter(
          (b) => b.type !== "BLOCK" && overlap(b, event),
        );
        return (
          <Card.Root key={`${event.start_at} ${event.title}`} p={3}>
            <Text fontWeight="medium">
              {range(event)} · {event.title}
            </Text>
            <Text fontSize="sm" muted>
              {t("event_all_tables")}
            </Text>
            {clashes.length > 0 && (
              <Box role="alert" fontSize="sm" color="red.500" mt={1}>
                {t("event_conflict", { count: clashes.length })}
                {clashes.map((b) => (
                  <Box key={b.id}>
                    {b.resource_name}, {range(b)} ·{" "}
                    {b.player_name ?? b.note ?? t("player_unknown")}
                  </Box>
                ))}
              </Box>
            )}
          </Card.Root>
        );
      })}

      <SimpleGrid minChildWidth="280px" gap={3}>
        {shown.map((resource) => {
          const own = bookings.filter((b) => b.resource_id === resource.id);
          const free = resource.active ? freeSlots(resource.id) : [];
          return (
            <Card.Root
              key={resource.id}
              p={3}
              role="group"
              aria-label={resource.name}
            >
              <VStack align="stretch" gap={2}>
                <Heading size="sm" as="h3">
                  {resource.name}
                  {!resource.active && ` (${t("inactive")})`}
                </Heading>
                {own.length === 0 && (
                  <Text fontSize="sm" muted>
                    {t("nothing_booked")}
                  </Text>
                )}
                {own.map((b) => (
                  <HStack key={b.id} justify="space-between" align="start">
                    <VStack align="start" gap={0} minW={0}>
                      <HStack gap={2} wrap="wrap">
                        <Text fontWeight="medium">{range(b)}</Text>
                        <Badge colorPalette={TYPE_COLOR[b.type]}>
                          {b.type === "PLAYER"
                            ? t("type_player")
                            : b.type === "STAFF"
                              ? t("type_staff")
                              : t("type_block")}
                        </Badge>
                      </HStack>
                      <Text fontSize="sm" wordBreak="break-word">
                        {b.type === "PLAYER"
                          ? [b.player_name ?? t("player_unknown"), b.note]
                              .filter(Boolean)
                              .join(" · ")
                          : b.note}
                      </Text>
                    </VStack>
                    <Button
                      size="xs"
                      variant="ghost"
                      colorPalette={b.type === "BLOCK" ? "blue" : "red"}
                      onClick={() => setCancelling(b)}
                    >
                      {t(b.type === "BLOCK" ? "confirm_open" : "cancel")}
                    </Button>
                  </HStack>
                ))}
                {free.length > 0 && (
                  <Box>
                    <Text fontSize="xs" muted mb={1}>
                      {t("free")}
                    </Text>
                    <HStack gap={1} wrap="wrap">
                      {free.map((slot) => {
                        const time = toDateTimeInput(
                          slot.start_at,
                          timezone,
                        ).slice(-5);
                        return (
                          <Button
                            key={slot.start_at}
                            size="xs"
                            variant="outline"
                            aria-label={t("free_slot", {
                              resource: resource.name,
                              time,
                            })}
                            onClick={() => startReserving(slot, resource.id)}
                          >
                            {time}
                          </Button>
                        );
                      })}
                    </HStack>
                  </Box>
                )}
              </VStack>
            </Card.Root>
          );
        })}
      </SimpleGrid>

      {reserving && (
        <ReserveDrawer
          placeId={placeId}
          timezone={timezone}
          date={date}
          resources={active}
          initial={reserving}
          onClose={() => setReserving(null)}
          onSaved={() => {
            setReserving(null);
            router.refresh();
          }}
        />
      )}
      {cancelling && (
        <CancelBookingDrawer
          placeId={placeId}
          booking={cancelling}
          when={range(cancelling)}
          // The same thing put on several tables at once.
          group={bookings.filter(
            (b) =>
              b.type !== "PLAYER" &&
              b.type === cancelling.type &&
              b.start_at === cancelling.start_at &&
              b.end_at === cancelling.end_at &&
              b.note === cancelling.note,
          )}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setCancelling(null);
            router.refresh();
          }}
        />
      )}
    </VStack>
  );
}
