import { describe, expect, it } from "vitest";
import {
  blockScopes,
  calendarDayBoundaries,
  changeWeek,
  expandCalendarDayBoundaries,
  padCalendarDayBoundaries,
  rowsToWeek,
  suggestHours,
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

  it.each([
    ["a closed day", [], [600, 1320]],
    ["a morning", [row([1], "10:00", "14:00")], [840, 960]],
    ["a late block", [row([1], "10:00", "23:00")], [1380, 1440]],
    ["a block until midnight", [row([1], "16:00", "00:00")], [840, 960]],
    ["a block past midnight", [row([1], "16:00", "02:00")], [840, 960]],
    ["only last night's hours", [row([7], "20:00", "02:00")], [120, 240]],
  ])("suggests free time next to %s", (_, rows, [from, to]) => {
    expect(suggestHours(rowsToWeek(rows), 1)).toEqual({ from, to });
  });

  it("continues Sunday night on Monday", () => {
    const week = rowsToWeek([row([7], "20:00", "02:00")]);
    expect(weekSegments(week)).toEqual([
      { block: week[0], day: 7, from: 1200, to: 1440 },
      { block: week[0], day: 1, from: 0, to: 120 },
    ]);
  });

  it("clips calendar grids to booking hours", () => {
    expect(calendarDayBoundaries([])).toEqual({
      start: "09:00",
      end: "24:00",
    });
    expect(calendarDayBoundaries(DAILY)).toEqual({
      start: "10:00",
      end: "22:00",
    });
    expect(calendarDayBoundaries([row([1], "05:30", "08:00")])).toEqual({
      start: "05:00",
      end: "08:00",
    });
  });

  it("uses a hybrid day when every block is overnight", () => {
    expect(calendarDayBoundaries([row([5, 6], "20:00", "02:00")])).toEqual({
      start: "20:00",
      end: "02:00",
    });
  });

  it("keeps round-the-clock rows on the full day", () => {
    expect(calendarDayBoundaries([row([1], "00:00", "00:00")])).toEqual({
      start: "00:00",
      end: "24:00",
    });
  });

  it("opens early morning for mixed overnight and weekday hours", () => {
    expect(
      calendarDayBoundaries([
        row([1, 2, 3, 4, 5], "10:00", "22:00"),
        row([6], "20:00", "02:00"),
      ]),
    ).toEqual({ start: "00:00", end: "24:00" });
  });

  it("widens bounds for items outside booking hours", () => {
    const base = { start: "10:00", end: "22:00" };
    const expanded = expandCalendarDayBoundaries(
      base,
      [
        {
          start_at: "2026-06-01T07:30:00+03:00",
          end_at: "2026-06-01T08:00:00+03:00",
        },
      ],
      "Europe/Moscow",
    );
    expect(expanded).toEqual({ start: "07:00", end: "22:00" });
  });

  it("uses the full day when overnight blocks overlap", () => {
    expect(
      calendarDayBoundaries([
        row([1], "23:00", "04:00"),
        row([1], "03:00", "01:00"),
      ]),
    ).toEqual({ start: "00:00", end: "24:00" });
  });

  it("opens the full day when an item sits outside a hybrid night", () => {
    const base = { start: "20:00", end: "02:00" };
    expect(
      expandCalendarDayBoundaries(
        base,
        [
          {
            start_at: "2026-06-01T21:00:00+03:00",
            end_at: "2026-06-01T22:00:00+03:00",
          },
        ],
        "Europe/Moscow",
      ),
    ).toEqual(base);
    expect(
      expandCalendarDayBoundaries(
        base,
        [
          {
            start_at: "2026-06-01T15:00:00+03:00",
            end_at: "2026-06-01T16:00:00+03:00",
          },
        ],
        "Europe/Moscow",
      ),
    ).toEqual({ start: "00:00", end: "24:00" });
  });

  it("pads an hour around booking hours", () => {
    expect(padCalendarDayBoundaries({ start: "10:00", end: "14:00" })).toEqual({
      start: "09:00",
      end: "15:00",
    });
    expect(padCalendarDayBoundaries({ start: "20:00", end: "02:00" })).toEqual({
      start: "19:00",
      end: "03:00",
    });
    expect(padCalendarDayBoundaries({ start: "02:00", end: "01:00" })).toEqual({
      start: "00:00",
      end: "24:00",
    });
  });
});
