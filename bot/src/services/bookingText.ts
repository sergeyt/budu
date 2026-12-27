import { DateTime } from "luxon";
import type { Locale } from "@/i18n.ts";

/** "2027-01-13" → "Wed, 13 Jan". */
export function dayText(date: string, locale: Locale): string {
  return DateTime.fromISO(date).setLocale(locale).toFormat("ccc, d LLL");
}

/** "Wed, 13 Jan, 18:00–19:00" at the place. */
export function slotText(
  slot: { start_at: string; end_at?: string },
  timezone: string,
  locale: Locale,
): string {
  const at = (iso: string) =>
    DateTime.fromISO(iso, { zone: timezone }).setLocale(locale);
  const start = at(slot.start_at).toFormat("ccc, d LLL, HH:mm");
  return slot.end_at ? `${start}–${at(slot.end_at).toFormat("HH:mm")}` : start;
}

/** "18:00–19:00" at the place. */
export const timesText = (
  range: { start_at: string; end_at: string },
  timezone: string,
): string =>
  [range.start_at, range.end_at]
    .map((iso) => DateTime.fromISO(iso, { zone: timezone }).toFormat("HH:mm"))
    .join("–");

/**
 * A slot's start as it travels in a button: minutes since 1970 in base 36,
 * because Telegram allows only 64 bytes there.
 */
export const packTime = (iso: string): string =>
  (Date.parse(iso) / 60_000).toString(36);
