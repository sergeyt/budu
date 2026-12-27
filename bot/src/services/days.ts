import { Info } from "luxon";
import { type Locale, t } from "@/i18n.ts";

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

/** Short weekday names, Monday first. */
export function weekdayLabels(locale: Locale): string[] {
  return Info.weekdays("short", { locale }).map(
    (d) => d[0].toUpperCase() + d.slice(1),
  );
}

/** [1, 3] → "Mon, Wed"; all seven → "Every day". */
export function formatDays(days: number[], locale: Locale): string {
  if (days.length === EVERY_DAY.length) {
    return t(locale, "days.every");
  }
  const labels = weekdayLabels(locale);
  return days.map((d) => labels[d - 1]).join(", ");
}

/** Next selection after a tap on a day button ("1"–"7" or "all"). */
export function toggleDays(selected: number[], tapped: string): number[] {
  if (tapped === "all") {
    return selected.length === EVERY_DAY.length ? [] : EVERY_DAY;
  }
  const day = Number(tapped);
  if (!EVERY_DAY.includes(day)) {
    return selected;
  }
  return selected.includes(day)
    ? selected.filter((d) => d !== day)
    : [...selected, day].sort();
}
