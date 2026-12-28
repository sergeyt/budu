"use client";

import useSWR from "swr";
import type { DaySlots } from "@budu/api-client/web";
import { api } from "@/lib/api";

/** Cache key for `GET /api/places/{id}/slots?date=`. */
export function daySlotsKey(placeId: string, date: string) {
  return ["places", placeId, "slots", date] as const;
}

const fetchDaySlots = ([, placeId, , date]: readonly [
  string,
  string,
  string,
  string,
]) => api.places.slots(placeId, date);

/** Free times of one day at a place. */
export function useDaySlots(placeId: string, date: string) {
  const { data, error, isLoading, mutate } = useSWR<DaySlots>(
    daySlotsKey(placeId, date),
    fetchDaySlots,
  );
  return {
    day: data ?? null,
    loadFailed: !!error,
    isLoading,
    reload: () => mutate(),
  };
}
