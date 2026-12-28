"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DateTime } from "luxon";
import { Text } from "@/ui/index";
import PlaceCalendar from "@/components/calendar/PlaceCalendar";
import {
  type BookableDay,
  type CalendarEvent,
  type CalendarItem,
  bookableDayItem,
  eventItem,
} from "@/components/calendar/items";
import DaySlotsDrawer from "@/components/booking/DaySlotsDrawer";
import { api, type BookingsApi } from "@/lib/api";
import EventDetailDrawer, {
  type EventDetailData,
} from "@/components/calendar/EventDetailDrawer";
import { useSelectedEvent } from "@/lib/hooks/useSelectedEvent";
import {
  expandCalendarDayBoundaries,
  type CalendarDayBoundaries,
} from "@/lib/bookingWeek";

type PlaceInfo = {
  id: string;
  name: string;
  timezone: string;
};

/** Events, busy times and bookable days; opens booking drawers when allowed. */
export default function PlayerPlaceCalendar({
  placeId,
  initialPlace,
  bookingEnabled,
  bookings,
  signInHref,
  myHref,
  onBooked,
  initialDayBoundaries,
}: {
  placeId: string;
  initialPlace: PlaceInfo;
  bookingEnabled: boolean;
  bookings: BookingsApi | null;
  signInHref?: string;
  myHref?: string;
  /** e.g. reload “my bookings” after booking from the empty-state calendar. */
  onBooked?: () => void;
  initialDayBoundaries?: CalendarDayBoundaries;
}) {
  const t = useTranslations("calendar");
  const router = useRouter();
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [place, setPlace] = useState<PlaceInfo>(initialPlace);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [bookDay, setBookDay] = useState<string | null>(null);
  const [hoursBounds, setHoursBounds] = useState<CalendarDayBoundaries>(
    initialDayBoundaries ?? { start: "09:00", end: "24:00" },
  );
  const dayBoundaries = useMemo(
    () => expandCalendarDayBoundaries(hoursBounds, items, place.timezone),
    [hoursBounds, items, place.timezone],
  );
  const bookableRef = useRef(new Map<string, BookableDay>());

  const loadRange = useCallback(
    async (from: Date, to: Date, isLatest: () => boolean) => {
      try {
        const [res, plans] = await Promise.all([
          fetch(
            `/api/places/${encodeURIComponent(placeId)}/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
          ),
          myHref ? api.bookings.mine().catch(() => null) : null,
        ]);
        if (!res.ok) {
          throw new Error(res.statusText);
        }
        const data = (await res.json()) as {
          place: PlaceInfo;
          events: CalendarEvent[];
          busy: { start_at: string; end_at: string }[];
          bookable_days: BookableDay[];
          day_boundaries?: { start: string; end: string };
        };
        if (!isLatest()) {
          return;
        }
        setPlace(data.place);
        if (data.day_boundaries) {
          setHoursBounds(data.day_boundaries);
        }
        const bookable = new Map(
          (bookingEnabled ? data.bookable_days : []).map((d) => [d.date, d]),
        );
        bookableRef.current = bookable;
        setItems([
          ...data.events.map(eventItem),
          ...(bookingEnabled
            ? data.bookable_days.map((d) =>
                bookableDayItem(
                  d,
                  t("bookable_day", { count: d.slot_count }),
                  data.place.timezone,
                ),
              )
            : []),
          ...data.busy.map((time, i) => ({
            ...time,
            id: `busy-${i}`,
            kind: "busy" as const,
            title: t("no_free_tables"),
          })),
          ...(plans?.bookings ?? [])
            .filter((b) => b.place_id === placeId)
            .map((b) => ({
              id: b.id,
              kind: "booking" as const,
              title: t("own_booking", { resource: b.resource_name }),
              start_at: b.start_at,
              end_at: b.end_at,
            })),
        ]);
        setRangeError(null);
      } catch {
        if (isLatest()) {
          setRangeError(t("load_failed"));
        }
      }
    },
    [placeId, myHref, bookingEnabled, t],
  );

  const loadEvent = useCallback(
    async (eventId: string) => {
      const res = await fetch(
        `/api/places/${encodeURIComponent(placeId)}/calendar/events/${encodeURIComponent(eventId)}`,
      );
      if (!res.ok) {
        throw new Error(res.statusText);
      }
      return (await res.json()) as EventDetailData;
    },
    [placeId],
  );
  const selected = useSelectedEvent(loadEvent);

  const openBookDay = (date: string) => {
    if (bookableRef.current.has(date)) {
      setBookDay(date);
    }
  };

  const openItem = ({ id, kind }: CalendarItem) => {
    if (kind === "event") {
      selected.open(id);
    } else if (kind === "booking" && myHref) {
      router.push(myHref);
    } else if (kind === "bookable") {
      openBookDay(id.slice("bookable-".length));
    }
  };

  const onDateClick = (date: string) => {
    openBookDay(date);
  };

  const onTimeClick = (time: Date) => {
    const clicked = time.getTime();
    const local = DateTime.fromJSDate(time, { zone: place.timezone });
    for (const day of [local, local.minus({ days: 1 })]) {
      const date = day.toFormat("yyyy-MM-dd");
      const summary = bookableRef.current.get(date);
      if (!summary) {
        continue;
      }
      if (
        clicked >= new Date(summary.start_at).getTime() &&
        clicked < new Date(summary.end_at).getTime()
      ) {
        openBookDay(date);
        return;
      }
    }
  };

  return (
    <>
      {rangeError && (
        <Text color="red.500" mb={2}>
          {rangeError}
        </Text>
      )}
      <PlaceCalendar
        timezone={place.timezone}
        items={items}
        dayBoundaries={dayBoundaries}
        refreshKey={refreshKey}
        onRangeChange={loadRange}
        onItemClick={openItem}
        onDateClick={bookingEnabled ? onDateClick : undefined}
        onTimeClick={bookingEnabled ? onTimeClick : undefined}
      />
      <EventDetailDrawer
        open={!!selected.selectedId}
        onClose={selected.close}
        event={selected.event}
        loading={selected.loading}
      />
      {bookDay && (
        <DaySlotsDrawer
          placeId={placeId}
          timezone={place.timezone}
          date={bookDay}
          bookings={bookings}
          signInHref={signInHref}
          onClose={() => setBookDay(null)}
          onBooked={() => {
            setRefreshKey((k) => k + 1);
            onBooked?.();
          }}
        />
      )}
    </>
  );
}
