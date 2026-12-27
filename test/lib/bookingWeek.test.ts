import { describe, expect, it } from "vitest";
import {
  blockScopes,
  changeWeek,
  rowsToWeek,
  weekOverlaps,
  weekSegments,
  weekToRows,
} from "@/lib/bookingWeek";

const row = (days: number[], opens: string, closes: string) => ({
  days_of_week: days,
  opens_at: opens,
  closes_at: closes,
  slot_minutes: 60,
});
const DAILY = [row([1, 2, 3, 4, 5, 6, 7], "10:00", "22:00")];

describe("booking week", () => {
  it("keeps weekend hours, a break and hours past midnight", () => {
    const rows = [
      row([1, 2, 3, 4], "10:00", "14:00"),
      row([1, 2, 3, 4], "16:00", "22:00"),
      row([5, 6], "12:00", "02:00"),
    ];
    expect(weekToRows(rowsToWeek(rows))).toEqual(rows);
  });

  it("offers the day, its half of the week and all days", () => {
    const week = rowsToWeek(DAILY);
    expect(blockScopes(week, week[5])).toEqual([
      [6],
      [6, 7],
      [1, 2, 3, 4, 5, 6, 7],
    ]);
  });

  it("offers one choice for a day with its own hours", () => {
    const week = rowsToWeek([
      row([1], "10:00", "12:00"),
      row([6], "10:00", "20:00"),
    ]);
    expect(blockScopes(week, week[1])).toEqual([[6]]);
  });

  it("changes and removes hours only on the chosen days", () => {
    const week = rowsToWeek(DAILY);
    const { day: _, ...hours } = { ...week[5], closes_at: "20:00" };
    const changed = changeWeek(week, [6, 7], week[5], hours);
    expect(weekToRows(changed)).toEqual([
      row([1, 2, 3, 4, 5], "10:00", "22:00"),
      row([6, 7], "10:00", "20:00"),
    ]);
    expect(weekToRows(changeWeek(changed, [7], changed[6], null))).toEqual([
      row([1, 2, 3, 4, 5], "10:00", "22:00"),
      row([6], "10:00", "20:00"),
    ]);
  });

  it("finds overlaps, also of two equal blocks", () => {
    const week = rowsToWeek(DAILY);
    const { day: _, ...hours } = week[0];
    expect(weekOverlaps(week)).toBe(false);
    expect(weekOverlaps(changeWeek(week, [1], null, hours))).toBe(true);
  });

  it("continues Sunday night on Monday", () => {
    const week = rowsToWeek([row([7], "20:00", "02:00")]);
    expect(weekSegments(week)).toEqual([
      { block: week[0], day: 7, from: 1200, to: 1440 },
      { block: week[0], day: 1, from: 0, to: 120 },
    ]);
  });
});
