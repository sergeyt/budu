"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Box } from "@chakra-ui/react";
import { LuMessageCircle, LuRepeat, LuSettings2 } from "react-icons/lu";
import { DateTime } from "luxon";
import type { BookingSettings, StaffBooking } from "@budu/api-client/web";
import IconAction from "@/components/IconAction";
import PageBar from "@/components/PageBar";
import { Text, toast } from "@/ui/index";
import PlaceCalendar from "@/components/calendar/PlaceCalendar";
import EventDetailDrawer, {
  type EventDetailData,
} from "@/components/calendar/EventDetailDrawer";
import {
  type CalendarItem,
  eventItem,
  groupBookings,
  overlap,
} from "@/components/calendar/items";
import CancelBookingDrawer from "@/components/booking/CancelBookingDrawer";
import ReserveDrawer, {
  type ReserveDraft,
} from "@/components/booking/ReserveDrawer";
import { api } from "@/lib/api";
import { slotAt } from "@/lib/bookingSlots";
import {
  calendarDayBoundaries,
  expandCalendarDayBoundaries,
  padCalendarDayBoundaries,
} from "@/lib/bookingWeek";
import { toDateTimeInput } from "@/lib/format";
import { useSelectedEvent } from "@/lib/hooks/useSelectedEvent";
import { localTimeToDate } from "@/lib/templates";

const loadEvent = (eventId: string): Promise<EventDetailData> =>
  api.events.detail(eventId);

/** A booking, or several that staff made at once. */
type BookingItem = CalendarItem & { bookings: StaffBooking[] };

/** Everything that happens at a place: events, bookings and closed tables. */
export default function AdminCalendarClient({
  placeId,
  placeName,
  settings,
  today,
  date,
}: {
  placeId: string;
  placeName: string;
  settings: BookingSettings;
  /** "YYYY-MM-DD" at the place. */
  today: string;
  /** Opens this day instead of the current week. */
  date?: string;
}) {
  const t = useTranslations("calendar");
  const ta = useTranslations("admin");
  const tb = useTranslations("booking_admin");
  const th = useTranslations("place_chats");
  const router = useRouter();
  const { timezone, booking_hours: hours } = settings;
  const tables = settings.resources.filter((r) => r.active);
  const tableCount = tables.length;
  const base = `/admin/places/${placeId}`;

  const [items, setItems] = useState<(CalendarItem | BookingItem)[]>([]);
  const dayBoundaries = useMemo(
    () =>
      expandCalendarDayBoundaries(
        padCalendarDayBoundaries(calendarDayBoundaries(hours)),
        items,
        timezone,
      ),
    [hours, items, timezone],
  );
  const [reserving, setReserving] = useState<ReserveDraft | null>(null);
  const [cancelling, setCancelling] = useState<BookingItem | null>(null);
  const [shownDate, setShownDate] = useState(date ?? today);
  const [refreshKey, setRefreshKey] = useState(0);
  const refresh = () => setRefreshKey((key) => key + 1);
  const selected = useSelectedEvent(loadEvent);

  const loadRange = useCallback(
    async (from: Date, to: Date, isLatest: () => boolean) => {
      const range = { from: from.toISOString(), to: to.toISOString() };
      try {
        const [events, day] = await Promise.all([
          api.places.events(placeId, range),
          api.bookingAdmin.list(placeId, range),
        ]);
        if (!isLatest()) {
          return;
        }
        const bookingItem = (bookings: StaffBooking[]): BookingItem => {
          const [first] = bookings;
          const isBlock = first.type === "BLOCK";
          const names =
            bookings.length > 1 && bookings.length === tableCount
              ? tb("all_tables")
              : bookings.map((b) => b.resource_name).join(", ");
          const who = [first.player_name, first.note].filter(Boolean);
          return {
            id: first.id,
            kind: isBlock
              ? "block"
              : day.events.some((e) => overlap(e, first))
                ? "conflict"
                : first.type === "STAFF"
                  ? "staff"
                  : "booking",
            title: [
              names,
              ...(who.length > 0 ? who : [tb("player_unknown")]),
            ].join(" · "),
            start_at: first.start_at,
            end_at: first.end_at,
            bookings,
          };
        };
        setItems([
          ...events.map((e) =>
            eventItem({ ...e, start_at: String(e.start_at) }),
          ),
          ...day.events
            .filter((e) => e.planned)
            .map(({ title, start_at, end_at }, i) => ({
              id: `planned-${i}`,
              kind: "planned" as const,
              title,
              start_at,
              end_at,
            })),
          ...groupBookings(day.bookings).map(bookingItem),
        ]);
      } catch {
        if (isLatest()) {
          toast.error({ title: t("load_failed") });
        }
      }
    },
    [placeId, tableCount, t, tb],
  );

  const openItem = (item: CalendarItem | BookingItem) => {
    if ("bookings" in item) {
      setCancelling(item);
    } else if (item.kind === "planned") {
      router.push(`${base}/templates`);
    } else {
      selected.open(item.id);
    }
  };

  const startReserving = (range?: { start: Date; end: Date }) =>
    setReserving({
      type: "STAFF",
      resource_ids: tables.length === 1 ? [tables[0].id] : [],
      start_at: range ? toDateTimeInput(range.start, timezone) : "",
      end_at: range ? toDateTimeInput(range.end, timezone) : "",
      note: "",
    });

  const reserveAt = (time: Date) => {
    const rows = hours.map((h) => ({
      ...h,
      opens_at: localTimeToDate(h.opens_at),
      closes_at: localTimeToDate(h.closes_at),
    }));
    const hour = DateTime.fromJSDate(time, { zone: timezone }).startOf("hour");
    startReserving(
      slotAt(rows, timezone, time) ?? {
        start: hour.toJSDate(),
        end: hour.plus({ hours: 1 }).toJSDate(),
      },
    );
  };

  return (
    <Box w="full">
      <PageBar
        crumbs={[{ label: ta("title"), href: "/admin" }]}
        title={placeName}
      >
        <IconAction label={t("templates_link")} href={`${base}/templates`}>
          <LuRepeat />
        </IconAction>
        <IconAction
          label={tb("settings_link")}
          href={`${base}/booking/settings`}
        >
          <LuSettings2 />
        </IconAction>
        <IconAction label={th("title")} href={`${base}/chats`}>
          <LuMessageCircle />
        </IconAction>
      </PageBar>
      <Box px={{ base: 2, md: 4 }} py={3}>
        <Text fontSize="xs" muted mb={2}>
          {timezone}
        </Text>
        <PlaceCalendar
          timezone={timezone}
          items={items}
          view={date ? "day" : "week"}
          date={date}
          dayBoundaries={dayBoundaries}
          onDateChange={setShownDate}
          onRangeChange={loadRange}
          refreshKey={refreshKey}
          onItemClick={openItem}
          onTimeClick={tableCount > 0 ? reserveAt : undefined}
        />
      </Box>
      <EventDetailDrawer
        open={!!selected.selectedId}
        onClose={selected.close}
        event={selected.event}
        loading={selected.loading}
        isAdmin
        onUpdated={() => {
          selected.reload();
          refresh();
        }}
      />
      {reserving && (
        <ReserveDrawer
          placeId={placeId}
          timezone={timezone}
          date={reserving.start_at.slice(0, 10) || shownDate}
          resources={tables}
          initial={reserving}
          onClose={() => setReserving(null)}
          onSaved={() => {
            setReserving(null);
            refresh();
          }}
        />
      )}
      {cancelling && (
        <CancelBookingDrawer
          placeId={placeId}
          timezone={timezone}
          bookings={cancelling.bookings}
          conflict={cancelling.kind === "conflict"}
          onClose={() => setCancelling(null)}
          onCancelled={() => {
            setCancelling(null);
            refresh();
          }}
        />
      )}
    </Box>
  );
}
