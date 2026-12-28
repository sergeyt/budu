import { DateTime } from "luxon";
import type { BookingSettings } from "@budu/api-client/web";
import { hoursOverlap } from "@/lib/bookingSlots";
import { localTimeToDate } from "@/lib/templates";

type BookingHours = BookingSettings["booking_hours"][number];

export type BlockHours = Omit<BookingHours, "days_of_week">;

/** Opening hours that start on one weekday (ISO, 1 = Monday). */
export type WeekBlock = BlockHours & { day: number };

/** The part of a block inside one day, in minutes from midnight. */
export type Segment = {
  block: WeekBlock;
  day: number;
  from: number;
  to: number;
};

const DAY = 24 * 60;

const hoursKey = (h: BlockHours) =>
  [h.opens_at, h.closes_at, h.slot_minutes].join("|");

const sortWeek = (week: WeekBlock[]) =>
  [...week].sort(
    (a, b) => a.day - b.day || a.opens_at.localeCompare(b.opens_at),
  );

export function toMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

/** "HH:MM"; the end of the day is "00:00". */
export function toTime(minutes: number): string {
  const inDay = minutes % DAY;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
}

export function rowsToWeek(rows: BookingHours[]): WeekBlock[] {
  return sortWeek(
    rows.flatMap(({ days_of_week: days, ...hours }) =>
      days.map((day) => ({ ...hours, day })),
    ),
  );
}

/** Days with the same hours share a row. */
export function weekToRows(week: WeekBlock[]): BookingHours[] {
  const rows = new Map<string, BookingHours>();
  for (const { day, ...hours } of sortWeek(week)) {
    const row = rows.get(hoursKey(hours));
    if (row) {
      row.days_of_week.push(day);
    } else {
      rows.set(hoursKey(hours), { ...hours, days_of_week: [day] });
    }
  }
  return [...rows.values()];
}

/**
 * Which days a change to this block can apply to, smallest first: its day, the
 * weekdays or the weekend, every day. Only days that have the same block.
 */
export function blockScopes(week: WeekBlock[], block: WeekBlock): number[][] {
  const all = sortWeek(week)
    .filter((b) => hoursKey(b) === hoursKey(block))
    .map((b) => b.day);
  const isWeekend = (day: number) => day >= 6;
  const half = all.filter((day) => isWeekend(day) === isWeekend(block.day));
  return [[block.day], half, all].filter(
    (days, i, scopes) => days.length !== scopes[i - 1]?.length,
  );
}

/** Put `hours` on these days, in place of `replaced` when it is given. */
export function changeWeek(
  week: WeekBlock[],
  days: number[],
  replaced: WeekBlock | null,
  hours: BlockHours | null,
): WeekBlock[] {
  const kept = week.filter(
    (b) =>
      !replaced || !days.includes(b.day) || hoursKey(b) !== hoursKey(replaced),
  );
  return sortWeek([
    ...kept,
    ...(hours ? days.map((day) => ({ ...hours, day })) : []),
  ]);
}

export function weekOverlaps(week: WeekBlock[]): boolean {
  return hoursOverlap(
    weekToRows(week).map((row) => ({
      ...row,
      opens_at: localTimeToDate(row.opens_at),
      closes_at: localTimeToDate(row.closes_at),
    })),
  );
}

/** Hours past midnight continue at the top of the next day. */
export function weekSegments(week: WeekBlock[]): Segment[] {
  return week.flatMap((block) => {
    const from = toMinutes(block.opens_at);
    const closes = toMinutes(block.closes_at);
    if (closes > from) {
      return [{ block, day: block.day, from, to: closes }];
    }
    const evening = { block, day: block.day, from, to: DAY };
    return closes === 0
      ? [evening]
      : [evening, { block, day: (block.day % 7) + 1, from: 0, to: closes }];
  });
}

export type CalendarDayBoundaries = { start: string; end: string };

const DEFAULT_CALENDAR_DAY: CalendarDayBoundaries = {
  start: "09:00",
  end: "24:00",
};

/** Day and week grids when the place has no booking hours to clip to. */
export const FULL_CALENDAR_DAY: CalendarDayBoundaries = {
  start: "00:00",
  end: "24:00",
};

function isRoundTheClockBlock(block: WeekBlock): boolean {
  return block.opens_at === block.closes_at;
}

function isOvernightBlock(block: WeekBlock): boolean {
  const opens = toMinutes(block.opens_at);
  const closes = toMinutes(block.closes_at);
  return closes > 0 && closes < opens;
}

function snapCalendarStart(minutes: number): string {
  return toTime(Math.floor(minutes / 60) * 60);
}

/** Whole hours; end-of-day is "24:00". */
function snapCalendarEnd(minutes: number): string {
  if (minutes >= DAY) {
    return "24:00";
  }
  const snapped = Math.ceil(minutes / 60) * 60;
  return snapped >= DAY ? "24:00" : toTime(snapped);
}

function calendarSpanMinutes(boundaries: CalendarDayBoundaries): {
  from: number;
  to: number;
} {
  const from = toMinutes(boundaries.start);
  const to = boundaries.end === "24:00" ? DAY : toMinutes(boundaries.end);
  return { from, to };
}

/** Hour range for week/day calendar grids, from a place's booking hours. */
export function calendarDayBoundaries(
  hours: BookingHours[],
): CalendarDayBoundaries {
  if (hours.length === 0) {
    return DEFAULT_CALENDAR_DAY;
  }
  const week = rowsToWeek(hours);
  if (week.some(isRoundTheClockBlock)) {
    return { start: "00:00", end: "24:00" };
  }
  const segments = weekSegments(week);
  let startMin = Math.min(...week.map((b) => toMinutes(b.opens_at)));
  let endMin = Math.max(...segments.map((s) => s.to));
  const morningTails = segments.filter((s) => s.from === 0 && s.to > 0);
  if (morningTails.length > 0 && !week.every(isOvernightBlock)) {
    startMin = Math.min(startMin, 0);
    endMin = Math.max(endMin, ...morningTails.map((s) => s.to));
  }

  if (week.length > 0 && week.every(isOvernightBlock)) {
    const earliestOpen = Math.min(...week.map((b) => toMinutes(b.opens_at)));
    const latestClose = Math.max(...week.map((b) => toMinutes(b.closes_at)));
    // One evening-to-morning window. Overlapping overnight blocks need the full day.
    if (latestClose > 0 && latestClose < earliestOpen) {
      return {
        start: snapCalendarStart(earliestOpen),
        end: snapCalendarEnd(latestClose),
      };
    }
    return FULL_CALENDAR_DAY;
  }

  const start = snapCalendarStart(startMin);
  const end = snapCalendarEnd(endMin);
  const { from, to } = calendarSpanMinutes({ start, end });
  if (from >= to) {
    return DEFAULT_CALENDAR_DAY;
  }
  return { start, end };
}

/** Widen booking-hour bounds so events and bookings outside them stay visible. */
export function expandCalendarDayBoundaries(
  base: CalendarDayBoundaries,
  items: { start_at: string; end_at: string }[],
  timezone: string,
): CalendarDayBoundaries {
  if (items.length === 0) {
    return base;
  }
  const baseStart = toMinutes(base.start);
  const baseEnd = base.end === "24:00" ? DAY : toMinutes(base.end);
  const isHybrid = baseStart > baseEnd;
  if (isHybrid) {
    const outside = items.some((item) =>
      itemOutsideHybrid(item, timezone, baseStart, baseEnd),
    );
    return outside ? FULL_CALENDAR_DAY : base;
  }
  let from = baseStart;
  let to = baseEnd;
  for (const { start_at, end_at } of items) {
    const start = DateTime.fromISO(start_at, { zone: timezone });
    const end = DateTime.fromISO(end_at, { zone: timezone });
    if (!start.isValid || !end.isValid) {
      continue;
    }
    let day = start.startOf("day");
    const lastDay = end.startOf("day");
    while (day <= lastDay) {
      const dayEnd = day.plus({ days: 1 });
      const segStart = day.equals(start.startOf("day")) ? start : day;
      const segEnd = DateTime.min(end, dayEnd);
      if (segStart < segEnd) {
        const fromMin = segStart.hour * 60 + segStart.minute;
        const toMin = segEnd.equals(dayEnd)
          ? DAY
          : segEnd.hour * 60 + segEnd.minute;
        from = Math.min(from, Math.floor(fromMin / 60) * 60);
        to = Math.max(to, Math.min(DAY, Math.ceil(toMin / 60) * 60));
      }
      day = day.plus({ days: 1 });
    }
  }
  const start = snapCalendarStart(from);
  const end = snapCalendarEnd(to);
  const span = calendarSpanMinutes({ start, end });
  if (span.from >= span.to) {
    return base;
  }
  return { start, end };
}

function itemOutsideHybrid(
  item: { start_at: string; end_at: string },
  timezone: string,
  baseStart: number,
  baseEnd: number,
): boolean {
  const start = DateTime.fromISO(item.start_at, { zone: timezone });
  const end = DateTime.fromISO(item.end_at, { zone: timezone });
  if (!start.isValid || !end.isValid) {
    return false;
  }
  let day = start.startOf("day");
  const lastDay = end.startOf("day");
  while (day <= lastDay) {
    const dayEnd = day.plus({ days: 1 });
    const segStart = day.equals(start.startOf("day")) ? start : day;
    const segEnd = DateTime.min(end, dayEnd);
    if (segStart < segEnd) {
      const fromMin = segStart.hour * 60 + segStart.minute;
      const toMin = segEnd.equals(dayEnd)
        ? DAY
        : segEnd.hour * 60 + segEnd.minute;
      // The closed gap is (baseEnd, baseStart): after the morning close, before the evening open.
      if (fromMin < baseStart && toMin > baseEnd) {
        return true;
      }
    }
    day = day.plus({ days: 1 });
  }
  return false;
}

/** One hour before opening and after closing, so staff can click just outside the slots. */
export function padCalendarDayBoundaries(
  bounds: CalendarDayBoundaries,
  minutes = 60,
): CalendarDayBoundaries {
  const start = toMinutes(bounds.start);
  const end = bounds.end === "24:00" ? DAY : toMinutes(bounds.end);
  if (start > end) {
    const paddedStart = start - minutes;
    const paddedEnd = end + minutes;
    // Padding that closes the daytime gap would invert the hybrid day.
    if (paddedStart <= 0 || paddedEnd >= DAY || paddedStart <= paddedEnd) {
      return FULL_CALENDAR_DAY;
    }
    return {
      start: snapCalendarStart(paddedStart),
      end: snapCalendarEnd(paddedEnd),
    };
  }
  return {
    start: snapCalendarStart(Math.max(0, start - minutes)),
    end: snapCalendarEnd(Math.min(DAY, end + minutes)),
  };
}

/** Two hours after the day's last block, or before the first if none are left. */
export function suggestHours(
  week: WeekBlock[],
  day: number,
): { from: number; to: number } {
  const blocks = weekSegments(week).filter((s) => s.day === day);
  if (blocks.length === 0) {
    return { from: 10 * 60, to: 22 * 60 };
  }
  const end = Math.max(...blocks.map((s) => s.to));
  if (end < DAY) {
    return { from: end, to: Math.min(DAY, end + 120) };
  }
  const start = Math.min(...blocks.map((s) => s.from));
  return { from: Math.max(0, start - 120), to: start };
}
