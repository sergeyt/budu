import type { Page } from "@playwright/test";
import { signInitData } from "../test/helpers/initData";
import { expect, test } from "./fixtures";
import { prisma } from "./helpers/db";

test.use({ viewport: { width: 390, height: 844 } });

const BOT_TOKEN = "123:e2e";

async function openInTelegram(page: Page, path: string, language: string) {
  const user = { id: 7000000009, first_name: "Nino", language_code: language };
  await page.route("https://telegram.org/js/telegram-web-app.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.addInitScript(
    ({ initData, user }) => {
      Object.assign(window, {
        Telegram: {
          WebApp: {
            initData,
            initDataUnsafe: { user },
            ready() {},
            expand() {},
            isVersionAtLeast: () => true,
            showConfirm: (_text: string, done: (ok: boolean) => void) =>
              done(true),
          },
        },
      });
    },
    { initData: signInitData(BOT_TOKEN, user), user },
  );
  await page.goto(path);
}

/** Makes the person `openInTelegram` signs in an admin of the place. */
async function makeAdmin(placeId: string) {
  await prisma.user.create({
    data: {
      name: "Nino",
      telegram_user_id: 7000000009n,
      admin_places: { create: { place_id: placeId } },
    },
  });
}

test("a player signs up and cancels in the Mini App in Russian", async ({
  page,
  seed,
}) => {
  await openInTelegram(page, `/tg/events/${seed.event.id}`, "ru");
  const cta = page.getByTestId("registration-cta");
  await expect(cta).toHaveText("Записаться");
  await cta.click();
  await expect(page.getByTestId("registration-status")).toBeVisible();
  await expect(page.getByText("Nino (вы)")).toBeVisible();
  await expect.poll(() => prisma.registration.count()).toBe(1);

  await cta.click();
  await expect(page.getByTestId("registration-status")).toHaveCount(0);
  await expect.poll(() => prisma.registration.count()).toBe(0);
});

test("a group link opens the event in English for other languages", async ({
  page,
  seed,
}) => {
  await openInTelegram(page, `/tg?tgWebAppStartParam=${seed.event.id}`, "en");
  await expect(page.getByText(seed.event.title)).toBeVisible();
  await expect(page.getByTestId("registration-cta")).toHaveText("Register");
});

test("a lost connection is reported, not shown as success", async ({
  page,
  seed,
}) => {
  await openInTelegram(page, `/tg/events/${seed.event.id}`, "en");
  await page.route("**/api/tg/events/*/register", (route) => route.abort());
  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("mini-app-error")).toContainText("confirm");
  await expect(page.getByTestId("registration-status")).toHaveCount(0);
});

test("outside Telegram it says where to open it", async ({ page, seed }) => {
  await page.goto(`/tg/events/${seed.event.id}`);
  await expect(page.getByTestId("mini-app-error")).toContainText("Telegram");
});

test("a player goes from the calendar to an event and back", async ({
  page,
  seed,
}) => {
  const other = await prisma.place.create({ data: { name: "Other Club" } });
  await openInTelegram(page, `/tg/calendar?place=${seed.place.id}`, "en");
  const event = page.getByTestId("tg-calendar-event");
  await expect(event).toContainText(seed.event.title);

  await event.click();
  await expect(page.getByTestId("registration-cta")).toHaveText("Register");
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(event).toContainText(seed.event.title);

  await page.getByLabel("Place").selectOption(other.id);
  await expect(page.getByText("No upcoming events.")).toBeVisible();
  await page.getByLabel("Place").selectOption(seed.place.id);
  await expect(event).toBeVisible();
});

test("an admin edits and cancels an event in the Mini App", async ({
  page,
  seed,
}) => {
  await makeAdmin(seed.place.id);
  await openInTelegram(page, `/tg/events/${seed.event.id}`, "en");
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Title").fill("Evening Session");
  await page.getByLabel("Description").fill("Bring indoor shoes");
  const places = page.getByLabel("Number of places");
  await places.clear();
  await places.pressSequentially("1e999");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("mini-app-error")).toContainText(
    "whole number",
  );
  await places.fill("12");
  await page.getByLabel("Start").fill("2020-01-01T19:00");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("mini-app-error")).toContainText("future");
  await page.getByLabel("Start").fill("2030-01-02T19:30");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByRole("heading", { name: "Evening Session" }),
  ).toBeVisible();
  await expect(page.getByText("Bring indoor shoes")).toBeVisible();
  await expect(page.getByText("Places taken: 0 of 12")).toBeVisible();
  await expect(page.getByText(/Jan 2.*7:30 PM/)).toBeVisible();

  await page.route("**/api/tg/events/*/cancel", (route) => route.abort(), {
    times: 1,
  });
  await page.getByRole("button", { name: "Cancel event" }).click();
  await page.getByLabel("Why is this event cancelled?").fill("No hall");
  const confirm = page.getByRole("button", { name: "Confirm cancel" });
  await confirm.click();
  await expect(page.getByTestId("mini-app-error")).toBeVisible();
  await confirm.click();
  await expect(page.getByText("This event has been cancelled.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit" })).toHaveCount(0);

  await prisma.event.updateMany({
    data: { start_at: new Date(Date.now() + 60 * 60 * 1000) },
  });
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByTestId("tg-calendar-event")).toContainText(
    "Cancelled",
  );
});
