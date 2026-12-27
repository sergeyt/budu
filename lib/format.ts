import { DateTime } from "luxon";
import type { DateLike } from "@/types/model";
import { toDateTime } from "@/lib/util";

export const formatCapacity = (val: number) =>
  Number.isFinite(val) ? val : "∞";

/** Value of a `datetime-local` field, in the venue's zone. */
export const toDateTimeInput = (startAt: DateLike, timezone: string) =>
  toDateTime(startAt).setZone(timezone).toFormat("yyyy-MM-dd'T'HH:mm");

export function formatEventDate(
  dateInput: DateLike,
  options: {
    t: (key: string) => string;
    locale: string;
    /** The venue's IANA zone: players may be looking from another one. */
    timezone: string;
  },
): string {
  const { t, locale, timezone } = options;
  const dt = toDateTime(dateInput).setZone(timezone);
  const now = DateTime.now().setZone(timezone);
  const time = dt.toFormat("HH:mm");

  if (dt.hasSame(now, "day")) {
    return `${t("today")} ${time}`;
  }

  if (dt.hasSame(now.plus({ days: 1 }), "day")) {
    return `${t("tomorrow")} ${time}`;
  }

  // otherwise → short month and day (include year if different)
  const includeYear = dt.year !== now.year;
  const date = dt.toLocaleString(
    {
      month: "short",
      day: "numeric",
      ...(includeYear && { year: "numeric" }),
    },
    { locale },
  );
  return `${date}, ${time}`;
}
