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

export type CalendarEventItem = {
  id: string;
  title: string;
  description?: string | null;
  start_at: string;
  duration_minutes?: number | null;
  status?: string;
};

function toZoned(
  iso: string,
  durationMinutes: number | null | undefined,
  timezone: string,
) {
  const mins = durationMinutes ?? 60;
  const start = Temporal.Instant.from(
    new Date(iso).toISOString(),
  ).toZonedDateTimeISO(timezone);
  const end = start.add({ minutes: mins });
  return { start, end };
}

export default function PlaceCalendar({
  timezone,
  events,
  onRangeChange,
  refreshKey = 0,
  onEventClick,
}: {
  timezone: string;
  events: CalendarEventItem[];
  /** `isLatest` turns false once another range is requested. */
  onRangeChange?: (
    from: Date,
    to: Date,
    isLatest: () => boolean,
  ) => Promise<void>;
  /** Change it to request the shown range again. */
  refreshKey?: number;
  onEventClick?: (eventId: string) => void;
}) {
  // en-GB rather than en-US: 24-hour clock, week starts on Monday.
  const locale = useLocale() === "en" ? "en-GB" : "ru-RU";
  const { colorMode } = useColorMode();
  const onRangeChangeRef = useRef(onRangeChange);
  const onEventClickRef = useRef(onEventClick);
  onRangeChangeRef.current = onRangeChange;
  onEventClickRef.current = onEventClick;

  const mapped = useMemo(
    () =>
      events.map((e) => {
        const { start, end } = toZoned(
          e.start_at,
          e.duration_minutes,
          timezone,
        );
        return {
          id: e.id,
          title: e.title,
          description: e.description ?? undefined,
          start,
          end,
          calendarId: e.status === "CANCELLED" ? "cancelled" : "default",
        };
      }),
    [events, timezone],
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
      await onRangeChangeRef.current?.(
        new Date(range.start.epochMilliseconds),
        new Date(range.end.epochMilliseconds),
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

  const calendar = useNextCalendarApp({
    views: [
      createViewDay(),
      createViewWeek(),
      createViewMonthGrid(),
      createViewWeekAgenda(),
      createViewMonthAgenda(),
    ],
    defaultView: createViewMonthGrid().name,
    locale,
    timezone: timezone as `${string}/${string}`,
    calendars: {
      default: {
        colorName: "default",
        lightColors: {
          main: "#1a73e8",
          container: "#d2e3fc",
          onContainer: "#174ea6",
        },
        darkColors: {
          main: "#8ab4f8",
          container: "#1e3a5f",
          onContainer: "#d2e3fc",
        },
      },
      cancelled: {
        colorName: "cancelled",
        lightColors: {
          main: "#9aa0a6",
          container: "#e8eaed",
          onContainer: "#5f6368",
        },
        darkColors: {
          main: "#9aa0a6",
          container: "#3c4043",
          onContainer: "#e8eaed",
        },
      },
    },
    events: mapped,
    callbacks: {
      onEventClick(calendarEvent) {
        onEventClickRef.current?.(String(calendarEvent.id));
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
  });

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

  if (!ready || !calendar) {
    return <Loading w="100%" h="calc(100dvh - 4rem)" minH="480px" />;
  }

  return (
    <Box
      w="100%"
      h="calc(100dvh - 4rem)"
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
