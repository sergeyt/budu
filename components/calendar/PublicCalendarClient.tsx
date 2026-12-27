"use client";

import { type ComponentProps, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Box } from "@chakra-ui/react";
import { Text } from "@/ui/index";
import PageBar from "@/components/PageBar";
import PlaceTabs from "@/components/PlaceTabs";
import SettingsLink from "@/components/SettingsLink";
import PlaceCalendar from "@/components/calendar/PlaceCalendar";
import {
  type CalendarEvent,
  type CalendarItem,
  eventItem,
} from "@/components/calendar/items";
import { api } from "@/lib/api";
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
  const tc = useTranslations("common");
  const router = useRouter();
  const myHref = tabs.my;
  const [items, setItems] = useState<CalendarItem[]>([]);
  const [place, setPlace] = useState<PlaceInfo>(initialPlace);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const loadRange = useCallback(
    async (from: Date, to: Date, isLatest: () => boolean) => {
      try {
        const [res, plans] = await Promise.all([
          fetch(
            `/api/places/${encodeURIComponent(placeId)}/calendar/events?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
          ),
          // Without them the calendar is still useful.
          myHref ? api.bookings.mine().catch(() => null) : null,
        ]);
        if (!res.ok) {
          throw new Error(res.statusText);
        }
        const data = (await res.json()) as {
          place: PlaceInfo;
          events: CalendarEvent[];
          busy: { start_at: string; end_at: string }[];
        };
        if (!isLatest()) {
          return;
        }
        setPlace(data.place);
        setItems([
          ...data.events.map(eventItem),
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
    [placeId, myHref, t],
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

  const openItem = ({ id, kind }: CalendarItem) => {
    if (kind === "event") {
      selected.open(id);
    } else if (kind === "booking" && myHref) {
      router.push(myHref);
    }
  };

  return (
    <Box as="main" id="main" w="full">
      <PageBar crumbs={[{ label: tc("home"), href: "/" }]} title={place.name}>
        <Text fontSize="sm" muted>
          {place.timezone}
        </Text>
        <SettingsLink />
      </PageBar>
      <Box px={{ base: 2, md: 4 }} py={3}>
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
          items={items}
          onRangeChange={loadRange}
          onItemClick={openItem}
        />
      </Box>
      <EventDetailDrawer
        open={!!selected.selectedId}
        onClose={selected.close}
        event={selected.event}
        loading={selected.loading}
      />
    </Box>
  );
}
