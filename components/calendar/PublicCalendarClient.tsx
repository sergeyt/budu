"use client";

import { type ComponentProps, useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Box, HStack } from "@chakra-ui/react";
import { Heading, Text } from "@/ui/index";
import PlaceTabs from "@/components/PlaceTabs";
import SettingsLink from "@/components/SettingsLink";
import PlaceCalendar, {
  type CalendarEventItem,
} from "@/components/calendar/PlaceCalendar";
import EventDetailDrawer, {
  type EventDetailData,
} from "@/components/calendar/EventDetailDrawer";
import { useSelectedEvent } from "@/lib/hooks/useSelectedEvent";

type PlaceInfo = { id: string; name: string; timezone: string };

export default function PublicCalendarClient({
  placeId,
  initialPlace,
  tabs,
}: {
  placeId: string;
  initialPlace: PlaceInfo;
  tabs: ComponentProps<typeof PlaceTabs>["hrefs"];
}) {
  const t = useTranslations("calendar");
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [place, setPlace] = useState<PlaceInfo>(initialPlace);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const loadRange = useCallback(
    async (from: Date, to: Date, isLatest: () => boolean) => {
      try {
        const res = await fetch(
          `/api/places/${encodeURIComponent(placeId)}/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
        );
        if (!res.ok) {
          throw new Error(res.statusText);
        }
        const data = (await res.json()) as {
          place: PlaceInfo;
          events: CalendarEventItem[];
        };
        if (!isLatest()) {
          return;
        }
        setPlace(data.place);
        setEvents(data.events);
        setRangeError(null);
      } catch {
        if (isLatest()) {
          setRangeError(t("load_failed"));
        }
      }
    },
    [placeId, t],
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

  return (
    <Box as="main" id="main" w="full" px={{ base: 2, md: 4 }} py={3}>
      <HStack justify="space-between" mb={2} px={1}>
        <Heading size="lg" as="h1" data-testid="place-calendar-name">
          {place.name}
        </Heading>
        <HStack>
          <Text fontSize="sm" muted>
            {place.timezone}
          </Text>
          <SettingsLink />
        </HStack>
      </HStack>
      <Box mb={2}>
        <PlaceTabs hrefs={tabs} current="calendar" />
      </Box>
      {rangeError && (
        <Text color="red.500" mb={2}>
          {rangeError}
        </Text>
      )}
      <PlaceCalendar
        timezone={place.timezone}
        events={events}
        onRangeChange={loadRange}
        onEventClick={selected.open}
      />
      <EventDetailDrawer
        open={!!selected.selectedId}
        onClose={selected.close}
        event={selected.event}
        loading={selected.loading}
      />
    </Box>
  );
}
