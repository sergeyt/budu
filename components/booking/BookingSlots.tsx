"use client";

import { useEffect, useState, useTransition } from "react";
import NextLink from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Box,
  CloseButton,
  Drawer,
  HStack,
  SimpleGrid,
  VStack,
} from "@chakra-ui/react";
import { DateTime } from "luxon";
import { ApiError } from "@budu/api-client";
import type { DaySlots, PlayerBooking } from "@budu/api-client/web";
import { Button, Heading, Input, Link, Loading, Text } from "@/ui/index";
import DayNav from "@/components/booking/DayNav";
import { bookingErrorKey } from "@/components/booking/errors";
import { formatRange } from "@/components/booking/format";
import { LabeledField } from "@/components/fields";
import { api, type BookingsApi } from "@/lib/api";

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
  const [loaded, setLoaded] = useState<{ date: string; day: DaySlots }>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [chosen, setChosen] = useState<Slot | null>(null);
  const [booked, setBooked] = useState<PlayerBooking | null>(null);
  const [error, setError] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` reloads
  useEffect(() => {
    let left = false;
    setLoadFailed(false);
    api.places.slots(placeId, date).then(
      (day) => {
        if (!left) {
          setLoaded({ date, day });
        }
      },
      () => {
        if (!left) {
          setLoadFailed(true);
        }
      },
    );
    return () => {
      left = true;
    };
  }, [placeId, date, version]);

  const range = (r: { start_at: string; end_at: string }) =>
    formatRange(r, { timezone, locale, date });
  const dayName = (iso: string) =>
    DateTime.fromISO(iso, { zone: timezone }).toLocaleString(
      { weekday: "long", day: "numeric", month: "long" },
      { locale },
    );
  const day = loaded?.date === date ? loaded.day : null;

  const failed = (err: unknown) => {
    const limit =
      err instanceof ApiError
        ? (err.details as { limit?: number } | undefined)?.limit
        : undefined;
    setError(t(bookingErrorKey(err), { count: limit ?? 0 }));
    setChosen(null);
    setVersion((v) => v + 1);
  };

  return (
    <VStack align="stretch" gap={4}>
      <DayNav
        date={date}
        today={today}
        min={today}
        max={loaded?.day.last_date}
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
          <Button variant="outline" onClick={() => setVersion((v) => v + 1)}>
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
          title={`${dayName(date)}, ${range(chosen)}`}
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
            setVersion((v) => v + 1);
          }}
          onFailed={failed}
        />
      )}
    </VStack>
  );
}

function BookDrawer({
  title,
  slot,
  resources,
  bookings,
  signInHref,
  onClose,
  onBooked,
  onFailed,
}: {
  title: string;
  slot: Slot;
  resources: DaySlots["resources"];
  bookings: BookingsApi | null;
  signInHref?: string;
  onClose: () => void;
  onBooked: (booking: PlayerBooking) => void;
  onFailed: (err: unknown) => void;
}) {
  const t = useTranslations("booking");
  // Picked before confirming, so a repeated tap can't take a second table.
  const [resourceId, setResourceId] = useState(resources[0].id);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const book = (client: BookingsApi) =>
    startTransition(async () => {
      try {
        onBooked(
          await client.book({
            resource_id: resourceId,
            start_at: slot.start_at,
            note: note.trim() || null,
          }),
        );
      } catch (err) {
        onFailed(err);
      }
    });

  return (
    <Drawer.Root
      open
      onOpenChange={(e) => {
        if (!e.open && !pending) {
          onClose();
        }
      }}
      placement="bottom"
    >
      <Drawer.Backdrop />
      <Drawer.Positioner>
        <Drawer.Content>
          <Drawer.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Drawer.CloseTrigger>
          <Drawer.Header>
            <Drawer.Title _firstLetter={{ textTransform: "uppercase" }}>
              {title}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body pb={6}>
            {bookings ? (
              <VStack align="stretch" gap={4} maxW="md">
                <VStack
                  align="stretch"
                  gap={1}
                  role="group"
                  aria-label={t("choose_table")}
                >
                  <Text fontSize="xs" muted>
                    {t("choose_table")}
                  </Text>
                  <HStack gap={1} wrap="wrap">
                    {resources.map((r) => (
                      <Button
                        key={r.id}
                        size="sm"
                        variant={r.id === resourceId ? "solid" : "outline"}
                        aria-pressed={r.id === resourceId}
                        onClick={() => setResourceId(r.id)}
                      >
                        {r.name}
                      </Button>
                    ))}
                  </HStack>
                </VStack>
                <LabeledField label={t("note")} hint={t("note_hint")}>
                  <Input
                    value={note}
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </LabeledField>
                <Button
                  onClick={() => book(bookings)}
                  loading={pending}
                  disabled={pending}
                >
                  {t("book")}
                </Button>
              </VStack>
            ) : (
              <Button asChild>
                <NextLink href={signInHref ?? "/"}>{t("sign_in")}</NextLink>
              </Button>
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
