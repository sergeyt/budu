import { DateTime } from "luxon";
import type { StaffBooking } from "@budu/api-client/web";

export type CalendarKind =
  | "event"
  | "cancelled"
  /** A weekly event that isn't created yet. */
  | "planned"
  | "booking"
  | "staff"
  | "block"
  /** A booking that an event overlaps. */
  | "conflict"
  /** No free tables; players see nothing more. */
  | "busy"
  /** At least one bookable slot that day. */
  | "bookable";

export type CalendarItem = {
  /** Unique in the calendar, and usable in a CSS selector. */
  id: string;
  kind: CalendarKind;
  title: string;
  start_at: string;
  end_at: string;
};

export type CalendarEvent = {
  id: string;
  title: string;
  start_at: string;
  duration_minutes?: number | null;
  status?: string;
};

type Range = { start_at: string; end_at: string };

/** ISO strings of the same (UTC) format compare as times. */
export const overlap = (a: Range, b: Range) =>
  a.start_at < b.end_at && a.end_at > b.start_at;

/** An event without a length counts as an hour, as on the server. */
export function eventItem(e: CalendarEvent): CalendarItem {
  const start = new Date(e.start_at);
  return {
    id: e.id,
    kind: e.status === "CANCELLED" ? "cancelled" : "event",
    title: e.title,
    start_at: start.toISOString(),
    end_at: new Date(
      start.getTime() + (e.duration_minutes ?? 60) * 60_000,
    ).toISOString(),
  };
}

export type BookableDay = {
  date: string;
  start_at: string;
  end_at: string;
  slot_count: number;
};

/** One bar per day that still has free table times. */
export function bookableDayItem(
  day: BookableDay,
  title: string,
  timezone: string,
): CalendarItem {
  let end = DateTime.fromISO(day.end_at, { zone: timezone });
  const openEnds = DateTime.fromISO(day.date, { zone: timezone }).endOf("day");
  if (end > openEnds) {
    end = openEnds;
  }
  return {
    id: `bookable-${day.date}`,
    kind: "bookable",
    title,
    start_at: day.start_at,
    end_at: end.toUTC().toISO() ?? day.end_at,
  };
}

/** Bookings staff made in one go, on several tables, belong together. */
export function groupBookings(bookings: StaffBooking[]): StaffBooking[][] {
  const groups = new Map<string, StaffBooking[]>();
  for (const b of bookings) {
    const key =
      b.type === "PLAYER"
        ? b.id
        : JSON.stringify([b.type, b.start_at, b.end_at, b.note]);
    groups.set(key, [...(groups.get(key) ?? []), b]);
  }
  return [...groups.values()];
}
