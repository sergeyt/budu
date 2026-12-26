import { DateTime, IANAZone, Info } from "luxon";

/**
 * Validate an IANA timezone string against the host's tz database.
 * `Intl.DateTimeFormat` would also work but accepts a wider grab-bag
 * (incl. abbreviations like "EST" that we explicitly don't want).
 */
export function isValidIanaZone(zone: string): boolean {
  return IANAZone.isValidZone(zone);
}

/**
 * Convert a Postgres TIME(0) Date (which Prisma surfaces as a Date pinned
 * to 1970-01-01 with only the time-of-day populated) to "HH:MM".
 */
export function dateToLocalTime(d: Date): string {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Parse "HH:MM" (or "HH:MM:SS") into a Date suitable for writing to a
 * Postgres TIME(0) column. We use UTC epoch + the time of day so the
 * local clock of whoever runs the code never bleeds into the value.
 */
export function localTimeToDate(s: string): Date {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) {
    throw new Error(`invalid localTime: ${JSON.stringify(s)}`);
  }
  const [, hh, mm, ss = "00"] = m;
  const h = Number(hh);
  const min = Number(mm);
  const sec = Number(ss);
  if (h < 0 || h > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) {
    throw new Error(`invalid localTime: ${JSON.stringify(s)}`);
  }
  return new Date(Date.UTC(1970, 0, 1, h, min, sec));
}

export type WeekdayName = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

const WEEKDAY_NAMES: WeekdayName[] = [
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
  "Sun",
];

/** ISO 1–7 → "Mon"…"Sun". Throws on out-of-range. */
export function weekdayName(isoDayOfWeek: number): WeekdayName {
  if (!Number.isInteger(isoDayOfWeek) || isoDayOfWeek < 1 || isoDayOfWeek > 7) {
    throw new Error(`invalid dayOfWeek: ${isoDayOfWeek}`);
  }
  return WEEKDAY_NAMES[isoDayOfWeek - 1];
}

/** Short weekday names for display, Monday first. */
export function weekdayLabels(locale: string): string[] {
  return Info.weekdays("short", { locale }).map(
    (d) => d[0].toUpperCase() + d.slice(1),
  );
}

/**
 * Compute upcoming occurrences of (daysOfWeek, localTime) in the
 * given IANA `timezone`, returned as UTC Dates. Luxon handles DST: the
 * local clock stays at the configured time, the UTC instant shifts.
 *
 * Caller decides the window:
 *   - `fromUtc` — only occurrences strictly after this instant
 *   - `daysAhead` — upper bound, exclusive
 *
 * Used both by the bot's materializer and by the admin UI's "next N"
 * preview, so it's a pure function with no I/O.
 */
export function nextOccurrencesUtc(input: {
  daysOfWeek: number[];
  localTime: Date; // 1970-01-01T<hh>:<mm>:<ss>Z
  timezone: string;
  fromUtc: Date;
  daysAhead: number;
}): Date[] {
  const { daysOfWeek, localTime, timezone, fromUtc, daysAhead } = input;
  const h = localTime.getUTCHours();
  const m = localTime.getUTCMinutes();
  const s = localTime.getUTCSeconds();

  const from = DateTime.fromJSDate(fromUtc, { zone: "utc" }).setZone(timezone);
  const end = from.plus({ days: daysAhead });

  // Set the clock on each day separately, so a day where DST skips that time
  // doesn't shift the ones after it. Luxon's `weekday` is ISO 1–7.
  const out: Date[] = [];
  for (let day = from.startOf("day"); day < end; day = day.plus({ days: 1 })) {
    const at = day.set({ hour: h, minute: m, second: s });
    if (daysOfWeek.includes(day.weekday) && at > from && at < end) {
      out.push(at.toUTC().toJSDate());
    }
  }
  return out;
}
