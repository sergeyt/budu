import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";

test("signed-out home shows Telegram and password login, not the event card", async ({
  page,
  seed,
}) => {
  expect(seed.place.name).toBe("E2E Club");
  await page.goto("/");
  await expect(page.getByTestId("signin-telegram")).toBeVisible();
  await expect(page.getByTestId("signin-username")).toBeVisible();
  await expect(page.getByTestId("signin-password")).toBeVisible();
  await expect(page.getByTestId("event-card")).toHaveCount(0);
});

test("wrong password stays on home with a login error", async ({
  page,
  seed: _,
}) => {
  await page.goto("/");
  await page.getByTestId("signin-username").fill("testuser");
  await page.getByTestId("signin-password").fill("wrong");
  await page.getByTestId("signin-submit").click();
  await expect(page).toHaveURL(/loginError=invalid_credentials/);
  await expect(page.getByTestId("signin-username")).toBeVisible();
});

test("testuser can register and unregister on the home event card", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testuser");
  await expect(page.getByTestId("event-card")).toContainText(seed.event.title);

  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("registration-status")).toBeVisible();

  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("registration-status")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("registration-status")).toHaveCount(0);
});

test("the participants sheet opens at once and shows a loader", async ({
  page,
  seed: _,
}) => {
  await loginAs(page, "testuser");
  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("registration-status")).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/participants", async (route) => {
    await held;
    await route.continue();
  });
  await page.getByTestId("participants-open").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByTestId("loading")).toBeVisible();

  release();
  await expect(sheet.getByText(/\(1\)/)).toBeVisible();
  await expect(sheet.getByTestId("loading")).toHaveCount(0);
});
