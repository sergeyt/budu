"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Box, HStack } from "@chakra-ui/react";
import { Heading, Link, Text, toast } from "@/ui/index";
import PlaceCalendar, {
  type CalendarEventItem,
} from "@/components/calendar/PlaceCalendar";
import EventDetailDrawer, {
  type EventDetailData,
} from "@/components/calendar/EventDetailDrawer";
import { api } from "@/lib/api";
import { useSelectedEvent } from "@/lib/hooks/useSelectedEvent";

const loadEvent = (eventId: string): Promise<EventDetailData> =>
  api.events.detail(eventId);

export default function AdminCalendarClient({
  placeId,
  placeName,
  timezone,
}: {
  placeId: string;
  placeName: string;
  timezone: string;
}) {
  const t = useTranslations("calendar");
  const [events, setEvents] = useState<CalendarEventItem[]>([]);

  const loadRange = useCallback(
    async (from: Date, to: Date, isLatest: () => boolean) => {
      try {
        const list = await api.places.events(placeId, {
          from: from.toISOString(),
          to: to.toISOString(),
        });
        if (!isLatest()) {
          return;
        }
        setEvents(
          list.map((e) => ({
            id: e.id,
            title: e.title,
            description: e.description,
            start_at:
              typeof e.start_at === "string" ? e.start_at : String(e.start_at),
            duration_minutes: e.duration_minutes,
            status: (e as { status?: string }).status,
          })),
        );
      } catch {
        if (isLatest()) {
          toast.error({ title: t("load_failed") });
        }
      }
    },
    [placeId, t],
  );

  const selected = useSelectedEvent(loadEvent);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <Box w="full" px={{ base: 2, md: 4 }} py={3}>
      <HStack justify="space-between" mb={2} flexWrap="wrap" gap={2}>
        <Heading size="lg" as="h1">
          {placeName} — {t("admin_title")}
        </Heading>
        <HStack gap={3}>
          <Link href={`/admin/places/${placeId}/templates`}>
            {t("templates_link")}
          </Link>
          <Link href={`/admin/places/${placeId}/booking`}>
            {t("booking_link")}
          </Link>
          <Link href="/admin">{t("admin_home")}</Link>
        </HStack>
      </HStack>
      <Text fontSize="sm" muted mb={2}>
        {timezone}
      </Text>
      <PlaceCalendar
        timezone={timezone}
        events={events}
        onRangeChange={loadRange}
        refreshKey={refreshKey}
        onEventClick={selected.open}
      />
      <EventDetailDrawer
        open={!!selected.selectedId}
        onClose={selected.close}
        event={selected.event}
        loading={selected.loading}
        isAdmin
        onUpdated={() => {
          selected.reload();
          setRefreshKey((key) => key + 1);
        }}
      />
    </Box>
  );
}
