"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import NextLink from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Badge, HStack, VStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import type { OwnPlans } from "@budu/api-client/web";
import { Button, Card, Link, Loading, Text } from "@/ui/index";
import { bookingErrorKey } from "@/components/booking/errors";
import { formatRange } from "@/components/booking/format";
import PlayerPlaceCalendar from "@/components/calendar/PlayerPlaceCalendar";
import type { BookingsApi } from "@/lib/api";
import { api } from "@/lib/api";
import type { CalendarDayBoundaries } from "@/lib/bookingWeek";
import { confirmDialog } from "@/lib/confirmDialog";

/** The player's table bookings and events ahead, soonest first. */
export default function MyPlans({
  bookings,
  eventHref,
  place,
  signInHref,
  dayBoundaries,
}: {
  bookings: BookingsApi;
  eventHref: (event: { id: string; place_id: string }) => string;
  /** Web “my” tab: empty list shows the place calendar instead of placeholder text. */
  place?: {
    id: string;
    name: string;
    timezone: string;
    booking_enabled: boolean;
  };
  signInHref?: string;
  dayBoundaries?: CalendarDayBoundaries;
}) {
  const t = useTranslations("booking");
  const locale = useLocale();
  const [plans, setPlans] = useState<OwnPlans | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    () =>
      bookings.mine().then(setPlans, (err) => {
        const key = bookingErrorKey(err);
        setError(t(key === "unconfirmed" ? "my_failed" : key, { count: 0 }));
      }),
    [bookings, t],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!plans) {
    return error ? (
      <Text role="alert" color="red.500">
        {error}
      </Text>
    ) : (
      <Loading />
    );
  }

  const cancel = (question: string, action: () => Promise<unknown>) =>
    startTransition(async () => {
      if (!(await confirmDialog(question))) {
        return;
      }
      setError(null);
      try {
        await action();
      } catch (err) {
        setError(t(bookingErrorKey(err), { count: 0 }));
      }
      await load();
    });

  const dayOf = (iso: string, timezone: string) => {
    const at = DateTime.fromISO(iso, { zone: timezone });
    return {
      date: at.toFormat("yyyy-MM-dd"),
      name: at.toLocaleString(
        { weekday: "short", day: "numeric", month: "short" },
        { locale },
      ),
      time: at.toFormat("HH:mm"),
    };
  };

  const items = [
    ...plans.bookings.map((b) => {
      const { date, name } = dayOf(b.start_at, b.place_timezone);
      const when = `${name}, ${formatRange(b, { timezone: b.place_timezone, locale, date })}`;
      return {
        id: b.id,
        start_at: b.start_at,
        when,
        title: b.resource_name,
        href: null,
        details: [b.place_name, b.note],
        waitlist: false,
        canCancel: new Date(b.cancel_until) >= new Date(),
        cancel: () =>
          cancel(t("confirm_cancel", { what: b.resource_name, when }), () =>
            bookings.cancel(b.id),
          ),
      };
    }),
    ...plans.events.map((e) => {
      const { name, time } = dayOf(e.start_at, e.place_timezone);
      const when = `${name}, ${time}`;
      return {
        id: e.id,
        start_at: e.start_at,
        when,
        title: e.title,
        href: eventHref(e),
        details: [e.place_name],
        waitlist: e.status === "RESERVED",
        canCancel: true,
        cancel: () =>
          cancel(t("confirm_leave", { what: e.title, when }), () =>
            bookings.leaveEvent(e.id),
          ),
      };
    }),
  ].sort((a, b) => a.start_at.localeCompare(b.start_at));

  if (items.length === 0) {
    if (place) {
      return (
        <PlayerPlaceCalendar
          placeId={place.id}
          initialPlace={place}
          bookingEnabled={place.booking_enabled}
          bookings={api.bookings}
          signInHref={signInHref}
          myHref={`/places/${place.id}/my`}
          initialDayBoundaries={dayBoundaries}
          onBooked={load}
        />
      );
    }
    return <Text muted>{t("my_empty")}</Text>;
  }

  return (
    <VStack align="stretch" gap={2}>
      {error && (
        <Text role="alert" color="red.500">
          {error}
        </Text>
      )}
      {items.map((item) => (
        <Card.Root
          key={item.id}
          p={3}
          role="group"
          aria-label={`${item.title}, ${item.when}`}
        >
          <HStack justify="space-between" align="start" gap={3}>
            <VStack align="start" gap={0} minW={0}>
              <Text fontWeight="medium">{item.when}</Text>
              <HStack gap={2} wrap="wrap">
                {item.href ? (
                  <Link asChild>
                    <NextLink href={item.href} prefetch={false}>
                      {item.title}
                    </NextLink>
                  </Link>
                ) : (
                  <Text>{item.title}</Text>
                )}
                {item.waitlist && (
                  <Badge colorPalette="orange">{t("waitlist")}</Badge>
                )}
              </HStack>
              <Text fontSize="sm" muted wordBreak="break-word">
                {item.details.filter(Boolean).join(" · ")}
              </Text>
              {!item.canCancel && (
                <Text fontSize="xs" muted>
                  {t("cancel_too_late")}
                </Text>
              )}
            </VStack>
            {item.canCancel && (
              <Button
                size="sm"
                variant="ghost"
                colorPalette="red"
                disabled={pending}
                onClick={item.cancel}
              >
                {t("cancel")}
              </Button>
            )}
          </HStack>
        </Card.Root>
      ))}
    </VStack>
  );
}
