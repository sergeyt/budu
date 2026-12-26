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
