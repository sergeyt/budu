import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";

test("pages load without browser errors", async ({ page, seed }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));

  await page.goto("/");
  await loginAs(page, "testadmin");
  const place = seed.place.id;
  for (const path of [
    "/",
    "/settings",
    `/places/${place}/calendar`,
    `/places/${place}/calendar?event=${seed.event.id}`,
    `/places/${place}/booking`,
    `/places/${place}/my`,
    "/admin",
    `/admin/places/${place}/calendar`,
    `/admin/places/${place}/templates`,
    `/admin/places/${place}/booking`,
    `/admin/places/${place}/booking/settings`,
  ]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(errors).toEqual([]);
});

test("the keyboard can skip to the main content", async ({ page, seed: _ }) => {
  await page.goto("/settings");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "К содержанию" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "На главную" })).toBeFocused();
});
