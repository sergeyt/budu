import { DateTime } from "luxon";

export type HoursRow = {
  days_of_week: number[];
  opens_at: Date; // 1970-01-01T<hh>:<mm>Z
  closes_at: Date; // at or before opens_at = the next day
  slot_minutes: number;
};

export type Slot = { start: Date; end: Date };

const DAY = 24 * 60;
const WEEK = 7 * DAY;
const minuteOfDay = (time: Date) =>
  time.getUTCHours() * 60 + time.getUTCMinutes();

/** Minutes from opening to closing by the clock on the wall. */
function openMinutes(row: HoursRow): number {
  const length = minuteOfDay(row.closes_at) - minuteOfDay(row.opens_at);
  return length > 0 ? length : length + DAY;
}

/** Whether two ranges of the week share any time, also past midnight. */
export function hoursOverlap(rows: HoursRow[]): boolean {
  const ranges = rows
    .flatMap((row) =>
      row.days_of_week.map((day) => {
        const from = (day - 1) * DAY + minuteOfDay(row.opens_at);
        return { from, to: from + openMinutes(row) };
      }),
    )
    .sort((a, b) => a.from - b.from);
  return ranges.some((range, i) => {
    const next = ranges[i + 1] ?? { from: ranges[0].from + WEEK };
    return range.to > next.from;
  });
}

/**
 * Slots of one opening day (`date` is "YYYY-MM-DD" at the place). A slot after
 * midnight belongs to the day the place opened. Slots keep their real length
 * when the clocks change.
 */
export function slotsForDay(
  rows: HoursRow[],
  timezone: string,
  date: string,
): Slot[] {
  const day = DateTime.fromISO(date, { zone: timezone }).startOf("day");
  const at = (base: DateTime, time: Date) =>
    base
      .set({ hour: time.getUTCHours(), minute: time.getUTCMinutes() })
      .toMillis();

  const slots: Slot[] = [];
  for (const row of rows) {
    if (!row.days_of_week.includes(day.weekday)) {
      continue;
    }
    const nextDay = minuteOfDay(row.closes_at) <= minuteOfDay(row.opens_at);
    const closes = at(nextDay ? day.plus({ days: 1 }) : day, row.closes_at);
    const length = row.slot_minutes * 60_000;
    for (
      let start = at(day, row.opens_at);
      start + length <= closes;
      start += length
    ) {
      slots.push({ start: new Date(start), end: new Date(start + length) });
    }
  }
  return slots.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** The slot starting exactly then, if the place offers one within its window. */
export function findSlot(
  rows: HoursRow[],
  timezone: string,
  start: Date,
  daysAhead: number,
  now: Date,
): Slot | undefined {
  const local = DateTime.fromJSDate(start, { zone: timezone });
  // After midnight the slot may belong to the day before.
  return [local, local.minus({ days: 1 })]
    .map((day) => day.toFormat("yyyy-MM-dd"))
    .filter((date) => date <= lastBookableDate(timezone, daysAhead, now))
    .flatMap((date) => slotsForDay(rows, timezone, date))
    .find((slot) => slot.start.getTime() === start.getTime());
}

export function lastBookableDate(
  timezone: string,
  daysAhead: number,
  now: Date,
): string {
  return DateTime.fromJSDate(now, { zone: timezone })
    .plus({ days: daysAhead })
    .toFormat("yyyy-MM-dd");
}

/** The slot that is on at that time, if the place is open then. */
export function slotAt(
  rows: HoursRow[],
  timezone: string,
  time: Date,
): Slot | undefined {
  const local = DateTime.fromJSDate(time, { zone: timezone });
  // After midnight the slot may belong to the day before.
  return [local, local.minus({ days: 1 })]
    .flatMap((day) => slotsForDay(rows, timezone, day.toFormat("yyyy-MM-dd")))
    .find((slot) => slot.start <= time && time < slot.end);
}

/**
 * When all of `count` resources are taken. Bookings of one resource never
 * overlap, so it is enough to count those going on at once.
 */
export function allTaken(taken: Slot[], count: number): Slot[] {
  const changes = new Map<number, number>();
  const change = (time: Date, by: number) =>
    changes.set(time.getTime(), (changes.get(time.getTime()) ?? 0) + by);
  for (const { start, end } of taken) {
    change(start, 1);
    change(end, -1);
  }
  const full: Slot[] = [];
  let going = 0;
  let since: number | null = null;
  for (const [time, by] of [...changes].sort(([a], [b]) => a - b)) {
    going += by;
    if (since === null && count > 0 && going >= count) {
      since = time;
    } else if (since !== null && going < count) {
      full.push({ start: new Date(since), end: new Date(time) });
      since = null;
    }
  }
  return full;
}
