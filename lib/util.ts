import { DateTime } from "luxon";
import type { DateLike } from "@/types/model";

/**
 * @param val - value to check
 * @returns whether the given value is defined
 */
export function isDefined<T>(val: T | undefined | null): val is T {
  return val !== undefined && val !== null;
}

export function toDateTime(val: DateLike): DateTime {
  if (val instanceof Date) {
    return DateTime.fromJSDate(val);
  }

  if (typeof val === "number") {
    // Assume it's a Unix timestamp in milliseconds
    return DateTime.fromMillis(val);
  }

  // Try ISO or common date formats
  const dt = DateTime.fromISO(val);
  if (dt.isValid) {
    return dt;
  }
  const alt = DateTime.fromRFC2822(val);
  if (alt.isValid) {
    return alt;
  }
  const num = Number(val);
  if (!Number.isNaN(num)) {
    return DateTime.fromMillis(num);
  }

  // Return invalid DateTime if nothing matched
  return DateTime.invalid("Invalid DateLike value");
}

/** Whether a typed number of places is empty (no limit) or a whole number. */
export const isValidCount = (raw: string) => /^\d{0,9}$/.test(raw.trim());

/** Call only when `isValidCount` is true. */
export const countOrNull = (raw: string) =>
  raw.trim() === "" ? null : Number(raw);

export function canRegisterNow(start: DateLike) {
  const startMs = toDateTime(start).toMillis();
  if (!Number.isFinite(startMs)) {
    return false;
  }
  const now = Date.now();
  const openAt = startMs - 24 * 60 * 60 * 1000;
  return now >= openAt && now < startMs;
}

/**
 * Count occurrences of `data[i][key]` and return a map of value → count.
 * Pass `init` to seed counts for keys that may not appear in `data`.
 */
export function countBy<T, K extends keyof T>(
  data: readonly T[],
  key: K,
  init: Record<string, number> = {},
): Record<string, number> {
  const acc: Record<string, number> = { ...init };
  for (const item of data) {
    const k = String(item[key]);
    acc[k] = (acc[k] ?? 0) + 1;
  }
  return acc;
}
