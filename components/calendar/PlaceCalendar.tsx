"use client";

import "temporal-polyfill/global";
import "@schedule-x/theme-default/dist/index.css";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { Box } from "@chakra-ui/react";
import { Loading, useColorMode } from "@/ui/index";
import { ScheduleXCalendar, useNextCalendarApp } from "@schedule-x/react";
import {
  createViewDay,
  createViewMonthAgenda,
  createViewMonthGrid,
  createViewWeek,
  createViewWeekAgenda,
} from "@schedule-x/calendar";

import { createCalendarControlsPlugin } from "@schedule-x/calendar-controls";
import { createScrollControllerPlugin } from "@schedule-x/scroll-controller";
import type { CalendarItem, CalendarKind } from "@/components/calendar/items";

type Colors = { main: string; container: string; onContainer: string };

const BLUE: [Colors, Colors] = [
  { main: "#1a73e8", container: "#d2e3fc", onContainer: "#174ea6" },
  { main: "#8ab4f8", container: "#1e3a5f", onContainer: "#d2e3fc" },
];
const GRAY: [Colors, Colors] = [
  { main: "#9aa0a6", container: "#e8eaed", onContainer: "#5f6368" },
  { main: "#9aa0a6", container: "#3c4043", onContainer: "#e8eaed" },
];
const GREEN: [Colors, Colors] = [
  { main: "#188038", container: "#ceead6", onContainer: "#0d652d" },
  { main: "#81c995", container: "#1e4429", onContainer: "#ceead6" },
];
const TEAL: [Colors, Colors] = [
  { main: "#00838f", container: "#cdeff2", onContainer: "#005662" },
  { main: "#78d9e2", container: "#12454b", onContainer: "#cdeff2" },
];
const ORANGE: [Colors, Colors] = [
  { main: "#e37400", container: "#feefc3", onContainer: "#8a4600" },
  { main: "#fcad70", container: "#5a3510", onContainer: "#feefc3" },
];
const RED: [Colors, Colors] = [
  { main: "#d93025", container: "#fad2cf", onContainer: "#a50e0e" },
  { main: "#f28b82", container: "#5c2320", onContainer: "#fad2cf" },
];
const PURPLE: [Colors, Colors] = [
  { main: "#9334e6", container: "#e8d4fd", onContainer: "#681da8" },
  { main: "#c58af9", container: "#4a148c", onContainer: "#e8d4fd" },
];

/** Light and dark colors. */
const COLORS: Record<CalendarKind, [Colors, Colors]> = {
  event: BLUE,
  cancelled: GRAY,
  planned: GRAY,
  booking: GREEN,
  staff: TEAL,
  block: GRAY,
  conflict: ORANGE,
  busy: RED,
  bookable: PURPLE,
};

const calendars = Object.fromEntries(
  Object.entries(COLORS).map(([colorName, [lightColors, darkColors]]) => [
    colorName,
    { colorName, lightColors, darkColors },
  ]),
);

function toZoned(iso: string, timezone: string) {
  return Temporal.Instant.from(iso).toZonedDateTimeISO(timezone);
}

/** The calendar draws anything that touches the next day as an all-day bar. */
function toZonedEnd(iso: string, timezone: string) {
  const end = toZoned(iso, timezone);
  return end.equals(end.startOfDay()) ? end.subtract({ seconds: 1 }) : end;
}

type PlaceCalendarProps<Item extends CalendarItem> = {
  timezone: string;
  items: Item[];
  /** View on opening. Phones show a day instead of a week. */
  view?: "day" | "week" | "month";
  /** "YYYY-MM-DD" shown on opening; today when left out. */
  date?: string;
  /** Visible hours in day and week views (whole-hour "HH:00", end may be "24:00"). */
  dayBoundaries?: { start: string; end: string };
  /** Another day was selected, also by moving to another week or month. */
  onDateChange?: (date: string) => void;
  /** `isLatest` turns false once another range is requested. */
  onRangeChange?: (
    from: Date,
    to: Date,
    isLatest: () => boolean,
  ) => Promise<void>;
  /** Change it to request the shown range again. */
  refreshKey?: number;
  onItemClick?: (item: Item) => void;
  /** A day cell in the month grid was clicked. */
  onDateClick?: (date: string) => void;
  /** An empty time in a day or week was clicked. */
  onTimeClick?: (time: Date) => void;
};

function PlaceCalendar<Item extends CalendarItem>({
  timezone,
  items,
  view = "month",
  date,
  dayBoundaries = { start: "09:00", end: "24:00" },
  onDateChange,
  onRangeChange,
  refreshKey = 0,
  onItemClick,
  onDateClick,
  onTimeClick,
}: PlaceCalendarProps<Item>) {
  // en-GB rather than en-US: 24-hour clock, week starts on Monday.
  const locale = useLocale() === "en" ? "en-GB" : "ru-RU";
  const { colorMode } = useColorMode();
  const onRangeChangeRef = useRef(onRangeChange);
  const onItemClickRef = useRef((_id: string) => {});
  const onDateClickRef = useRef(onDateClick);
  const onTimeClickRef = useRef(onTimeClick);
  const onDateChangeRef = useRef(onDateChange);
  onRangeChangeRef.current = onRangeChange;
  onDateChangeRef.current = onDateChange;
  onDateClickRef.current = onDateClick;
  onTimeClickRef.current = onTimeClick;
  onItemClickRef.current = (id) => {
    const item = items.find((i) => i.id === id);
    if (item) {
      onItemClick?.(item);
    }
  };

  const mapped = useMemo(
    () =>
      items.map((item) => ({
        id: item.id,
        title: item.title,
        start: toZoned(item.start_at, timezone),
        end: toZonedEnd(item.end_at, timezone),
        calendarId: item.kind,
      })),
    [items, timezone],
  );

  const [loading, setLoading] = useState(false);
  const lastRequest = useRef(0);
  const lastRange = useRef<{
    start: Temporal.ZonedDateTime;
    end: Temporal.ZonedDateTime;
  } | null>(null);
  const reportRange = async (range: {
    start: Temporal.ZonedDateTime;
    end: Temporal.ZonedDateTime;
  }) => {
    lastRange.current = range;
    const request = ++lastRequest.current;
    const isLatest = () => request === lastRequest.current;
    setLoading(true);
    try {
      // The range stops at the visible hours. Ask for whole days, or what is
      // outside them never loads and can't widen the grid.
      const from = range.start.startOfDay();
      const endDay = range.end.startOfDay();
      const to = range.end.equals(endDay) ? endDay : endDay.add({ days: 1 });
      await onRangeChangeRef.current?.(
        new Date(from.epochMilliseconds),
        new Date(to.epochMilliseconds),
        isLatest,
      );
    } finally {
      if (isLatest()) {
        setLoading(false);
      }
    }
  };

  const reportRangeRef = useRef(reportRange);
  reportRangeRef.current = reportRange;
  useEffect(() => {
    if (refreshKey > 0 && lastRange.current) {
      void reportRangeRef.current(lastRange.current);
    }
  }, [refreshKey]);

  const [{ plugins, calendarControls }] = useState(() => {
    const calendarControls = createCalendarControlsPlugin();
    return {
      calendarControls,
      plugins: [
        createScrollControllerPlugin({ initialScroll: dayBoundaries.start }),
        calendarControls,
      ],
    };
  });
  const views = {
    day: createViewDay(),
    week: createViewWeek(),
    month: createViewMonthGrid(),
  };
  const calendar = useNextCalendarApp(
    {
      views: [
        views.day,
        views.week,
        views.month,
        createViewWeekAgenda(),
        createViewMonthAgenda(),
      ],
      defaultView: views[view].name,
      dayBoundaries,
      ...(date && { selectedDate: Temporal.PlainDate.from(date) }),
      // Leaves room to click a time that already has something.
      weekOptions: { eventWidth: 95 },
      locale,
      timezone: timezone as `${string}/${string}`,
      calendars,
      events: mapped,
      callbacks: {
        onEventClick(calendarEvent) {
          onItemClickRef.current(String(calendarEvent.id));
        },
        onSelectedDateUpdate(day) {
          onDateChangeRef.current?.(day.toString());
        },
        onClickDate(day) {
          onDateClickRef.current?.(day.toString());
        },
        onClickDateTime(time) {
          onTimeClickRef.current?.(new Date(time.epochMilliseconds));
        },
        // `onRangeUpdate` skips the first range, so report that one here.
        beforeRender($app) {
          const range = $app.calendarState.range.value;
          if (range) {
            void reportRange(range);
          }
        },
        onRangeUpdate: reportRange,
      },
    },
    plugins,
  );

  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (calendar) {
      setReady(true);
    }
  }, [calendar]);

  useEffect(() => {
    if (!calendar) {
      return;
    }
    calendar.events.set(mapped);
  }, [calendar, mapped]);

  useEffect(() => {
    if (calendar && colorMode) {
      calendar.setTheme(colorMode);
    }
  }, [calendar, colorMode]);

  useEffect(() => {
    if (!calendar) {
      return;
    }
    calendarControls.setDayBoundaries(dayBoundaries);
    // Boundaries alone leave the old range, which hides what they uncovered.
    calendarControls.setView(calendarControls.getView());
  }, [calendar, calendarControls, dayBoundaries]);

  if (!ready || !calendar) {
    return <Loading w="100%" h="calc(100dvh - 7rem)" minH="480px" />;
  }

  return (
    <Box
      w="100%"
      h="calc(100dvh - 7rem)"
      minH="480px"
      className="sx-calendar-wrap"
      position="relative"
      aria-busy={loading}
      css={{
        "& .sx-react-calendar-wrapper": {
          width: "100%",
          height: "100%",
          maxWidth: "100%",
        },
      }}
    >
      <ScheduleXCalendar calendarApp={calendar} />
      {loading && (
        // Lets clicks through, so moving on to another month isn't blocked.
        <Loading position="absolute" inset={0} pointerEvents="none" />
      )}
    </Box>
  );
}

export default PlaceCalendar;
