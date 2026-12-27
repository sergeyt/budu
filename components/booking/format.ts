import { DateTime } from "luxon";

/** "18:00–19:00"; an end on another day than `date` also shows its date. */
export function formatRange(
  range: { start_at: string; end_at: string },
  {
    timezone,
    locale,
    date,
  }: { timezone: string; locale: string; date: string },
): string {
  return [range.start_at, range.end_at]
    .map((iso) => {
      const time = DateTime.fromISO(iso, { zone: timezone });
      const clock = time.toFormat("HH:mm");
      return time.toFormat("yyyy-MM-dd") === date
        ? clock
        : `${time.toLocaleString({ day: "numeric", month: "short" }, { locale })}, ${clock}`;
    })
    .join("–");
}
