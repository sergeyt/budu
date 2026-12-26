import { assertEquals } from "jsr:@std/assert@^1.0.0";
import { formatDays, toggleDays } from "@/services/days.ts";

Deno.test("formatDays: names the days in the reader's language", () => {
  assertEquals(formatDays([1, 3], "en"), "Mon, Wed");
  assertEquals(formatDays([1, 3], "ru"), "Пн, Ср");
  assertEquals(formatDays([1, 2, 3, 4, 5, 6, 7], "en"), "Every day");
});

Deno.test("toggleDays: adds, removes and keeps week order", () => {
  assertEquals(toggleDays([3], "1"), [1, 3]);
  assertEquals(toggleDays([1, 3], "3"), [1]);
  assertEquals(toggleDays([1], "all").length, 7);
  assertEquals(toggleDays([1, 2, 3, 4, 5, 6, 7], "all"), []);
  assertEquals(toggleDays([1], "bogus"), [1]);
});
