import { describe, expect, it } from "vitest";
import { formatDuration, parseDuration } from "@/lib/duration";

describe("parseDuration", () => {
  it.each([
    ["1d", 1440],
    ["1d 1m", 1441],
    ["1d12h", 36 * 60],
    [" 2H 30M ", 150],
    ["1w", 7 * 1440],
    ["1д 2ч", 26 * 60],
    ["90 мин", 90],
    ["90", 90],
    ["0", 0],
  ])("reads %j", (raw, minutes) => {
    expect(parseDuration(raw)).toBe(minutes);
  });

  it.each(["", "d", "1x", "1h30", "-1h", "1.5h", "1d, 2h", "1constructor"])(
    "refuses %j",
    (raw) => {
      expect(parseDuration(raw)).toBeNull();
    },
  );
});

describe("formatDuration", () => {
  it("writes text that parses back", () => {
    for (const minutes of [0, 1, 60, 1440, 1501, 8 * 1440]) {
      for (const locale of ["en", "ru"] as const) {
        expect(parseDuration(formatDuration(minutes, locale))).toBe(minutes);
      }
    }
    expect(formatDuration(1501)).toBe("1d 1h 1m");
    expect(formatDuration(1500, "ru")).toBe("1д 1ч");
  });
});
