"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { EventDetailData } from "@/components/calendar/EventDetailDrawer";

function urlWithEvent(eventId: string | null) {
  const url = new URL(window.location.href);
  if (eventId) {
    url.searchParams.set("event", eventId);
  } else {
    url.searchParams.delete("event");
  }
  return url;
}

/**
 * The event open in the calendar drawer. It lives in `?event=`, so it can be
 * shared and closed with the browser's Back. `load` must be stable.
 */
export function useSelectedEvent(
  load: (eventId: string) => Promise<EventDetailData>,
) {
  const selectedId = useSearchParams().get("event");
  const [loaded, setLoaded] = useState<{
    id: string;
    data: EventDetailData | null;
  } | null>(null);
  const latestId = useRef(selectedId);
  latestId.current = selectedId;
  const openedHere = useRef(false);

  const fetchEvent = useCallback(
    async (id: string) => {
      const data = await load(id).catch(() => null);
      if (latestId.current === id) {
        setLoaded({ id, data });
      }
    },
    [load],
  );

  useEffect(() => {
    setLoaded(null);
    if (selectedId) {
      void fetchEvent(selectedId);
    }
  }, [selectedId, fetchEvent]);

  const current = loaded?.id === selectedId ? loaded : null;

  return {
    selectedId,
    event: current?.data ?? null,
    loading: !!selectedId && !current,
    open: (eventId: string) => {
      openedHere.current = true;
      window.history.pushState(null, "", urlWithEvent(eventId));
    },
    close: () => {
      if (openedHere.current) {
        openedHere.current = false;
        window.history.back();
      } else {
        window.history.replaceState(null, "", urlWithEvent(null));
      }
    },
    reload: () => {
      if (selectedId) {
        void fetchEvent(selectedId);
      }
    },
  };
}
