import { describe, expect, it } from "vitest";
import { findSlot, hoursOverlap, slotsForDay } from "@/lib/bookingSlots";
import { localTimeToDate } from "@/lib/templates";

const hours = (
  days: number[],
  opens: string,
  closes: string,
  minutes = 60,
) => ({
  days_of_week: days,
  opens_at: localTimeToDate(opens),
  closes_at: localTimeToDate(closes),
  slot_minutes: minutes,
});

const starts = (...args: Parameters<typeof slotsForDay>) =>
  slotsForDay(...args).map((s) => s.start.toISOString().slice(5, 16));

describe("slotsForDay", () => {
  const MONDAY = "2027-01-11";

  it("splits the opening hours and drops a short remainder", () => {
    expect(
      starts([hours([1], "10:00", "14:00", 90)], "Asia/Tbilisi", MONDAY),
    ).toEqual(["01-11T06:00", "01-11T07:30"]);
  });

  it("offers nothing on a closed day", () => {
    expect(starts([hours([2], "10:00", "14:00")], "UTC", MONDAY)).toEqual([]);
  });

  it("leaves out a gap kept for a weekly tournament", () => {
    const rows = [
      hours([1], "20:00", "22:00"),
      hours([1], "10:00", "12:00", 30),
    ];
    expect(starts(rows, "UTC", MONDAY)).toEqual([
      "01-11T10:00",
      "01-11T10:30",
      "01-11T11:00",
      "01-11T11:30",
      "01-11T20:00",
      "01-11T21:00",
    ]);
  });

  it("keeps slots after midnight with the day the place opened", () => {
    const rows = [hours([1], "22:00", "01:00")];
    expect(starts(rows, "UTC", MONDAY)).toEqual([
      "01-11T22:00",
      "01-11T23:00",
      "01-12T00:00",
    ]);
    expect(starts(rows, "UTC", "2027-01-12")).toEqual([]);
  });

  it("is open all day when closing equals opening", () => {
    const rows = [hours([1], "00:00", "00:00")];
    expect(starts(rows, "UTC", MONDAY)).toHaveLength(24);
  });

  it("keeps real slot lengths when the clocks change", () => {
    const rows = [hours([7], "00:00", "06:00")];
    // Berlin skips 02:00 on 28 March and repeats it on 31 October.
    const spring = slotsForDay(rows, "Europe/Berlin", "2027-03-28");
    const autumn = slotsForDay(rows, "Europe/Berlin", "2027-10-31");
    expect([spring.length, autumn.length]).toEqual([5, 7]);
    for (const slot of [...spring, ...autumn]) {
      expect(slot.end.getTime() - slot.start.getTime()).toBe(3_600_000);
    }
  });
});

describe("findSlot", () => {
  const rows = [hours([1, 2, 3, 4, 5, 6, 7], "22:00", "01:00")];
  const now = new Date("2027-01-11T12:00:00Z");
  const find = (start: string) =>
    findSlot(rows, "UTC", new Date(start), 1, now)?.end.toISOString();

  it("accepts only exact slot starts", () => {
    expect(find("2027-01-11T22:00:00Z")).toBe("2027-01-11T23:00:00.000Z");
    expect(find("2027-01-11T22:30:00Z")).toBeUndefined();
  });

  it("counts a slot after midnight as the last bookable evening", () => {
    expect(find("2027-01-13T00:00:00Z")).toBe("2027-01-13T01:00:00.000Z");
    expect(find("2027-01-13T22:00:00Z")).toBeUndefined();
  });
});

describe("hoursOverlap", () => {
  it.each([
    ["none", [], false],
    [
      "touching",
      [hours([1], "10:00", "12:00"), hours([1], "12:00", "14:00")],
      false,
    ],
    [
      "the same day",
      [hours([1, 3], "10:00", "13:00"), hours([3], "12:00", "14:00")],
      true,
    ],
    [
      "past midnight",
      [hours([1], "22:00", "02:00"), hours([2], "01:00", "05:00")],
      true,
    ],
    [
      "Sunday into Monday",
      [hours([7], "22:00", "02:00"), hours([1], "01:00", "05:00")],
      true,
    ],
    [
      "one range around the clock",
      [hours([1, 2, 3, 4, 5, 6, 7], "00:00", "00:00")],
      false,
    ],
  ])("%s", (_, rows, expected) => {
    expect(hoursOverlap(rows)).toBe(expected);
  });
});
