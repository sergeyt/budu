import { loginAs } from "./helpers/auth";
import { main } from "./helpers/main";
import { expect, test } from "./fixtures";

test("language and theme choices apply and survive a reload", async ({
  page,
  seed,
}) => {
  await page.goto("/");
  await page.getByTestId("settings-link").click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveClass(/dark/);

  await page.goto(`/places/${seed.place.id}/calendar`);
  await expect(page.locator(".sx__month-grid-day").first()).toBeVisible();
  await expect(page.locator(".sx__calendar-wrapper.is-dark")).toBeVisible();
});

test("a signed-in user's language follows the account", async ({
  page,
  context,
  seed: _,
}) => {
  await loginAs(page, "testadmin");
  await page.goto("/settings");
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

  await context.clearCookies();
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await loginAs(page, "testadmin");
  await page.goto("/admin");
  await expect(main(page).getByText("E2E Club — calendar")).toBeVisible();
});
