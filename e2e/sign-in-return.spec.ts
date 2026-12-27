import { createWebLoginToken } from "../lib/telegramLinkCode";
import { expect, test } from "./fixtures";
import { prisma } from "./helpers/db";
import { E2E_PLAYER } from "./helpers/seed";

test("signing in from an event returns to that event", async ({
  page,
  seed,
}) => {
  await page.goto(`/places/${seed.place.id}/calendar?event=${seed.event.id}`);
  await page.getByTestId("sign-in-to-register").click();

  await expect(page.getByTestId("signin-telegram")).toHaveAttribute(
    "href",
    new RegExp(`\\?start=login_${seed.event.id}$`),
  );

  await page.getByTestId("signin-username").fill(E2E_PLAYER.username);
  await page.getByTestId("signin-password").fill("wrong");
  await page.getByTestId("signin-submit").click();
  await expect(page).toHaveURL(/loginError=/);

  await page.getByTestId("signin-username").fill(E2E_PLAYER.username);
  await page.getByTestId("signin-password").fill(E2E_PLAYER.password);
  await page.getByTestId("signin-submit").click();
  await expect(page).toHaveURL(
    `/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(page.getByTestId("registration-cta")).toBeVisible();
});

test("the bot's sign-in link opens the event", async ({ page, seed }) => {
  const token = createWebLoginToken(seed.testuser.id);
  await page.goto(
    `/api/auth/telegram-login?token=${token}&event=${seed.event.id}`,
  );
  await expect(page).toHaveURL(
    `/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(page.getByTestId("registration-cta")).toBeVisible();
});

test("a Telegram player stays signed in, even before any place exists", async ({
  page,
  seed,
}) => {
  await prisma.user.update({
    where: { id: seed.testuser.id },
    data: { telegram_user_id: BigInt(7_300_000_000) },
  });
  await prisma.place.deleteMany();

  const token = createWebLoginToken(seed.testuser.id);
  await page.goto(`/api/auth/telegram-login?token=${token}`);
  await expect(page.getByTestId("place-picker")).toBeVisible();

  const session = await page.request.get("/api/auth/session");
  expect(await session.json()).toEqual({
    expires: expect.any(String),
    user: {
      id: seed.testuser.id,
      locale: null,
      name: seed.testuser.name,
      email: seed.testuser.email,
      image: null,
      role: "USER",
    },
  });
});

test("an unknown event or a web address falls back to home", async ({
  page,
  seed,
}) => {
  for (const event of ["missing", "https://evil.example", "//evil.example"]) {
    const token = createWebLoginToken(seed.testuser.id);
    await page.goto(
      `/api/auth/telegram-login?token=${token}&event=${encodeURIComponent(event)}`,
    );
    await expect(page.getByTestId("place-picker")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/");
  }
});

test("only Telegram Web may embed the Mini App", async ({ request, seed }) => {
  const home = await request.get("/");
  expect(home.headers()["x-frame-options"]).toBe("DENY");
  const calendar = await request.get(`/places/${seed.place.id}/calendar`);
  expect(calendar.headers()["x-frame-options"]).toBe("DENY");

  for (const path of [
    `/tg/events/${seed.event.id}`,
    `/tg?tgWebAppStartParam=${seed.event.id}`,
  ]) {
    const headers = (await request.get(path)).headers();
    expect(headers["x-frame-options"]).toBeUndefined();
    expect(headers["content-security-policy"]).toBe(
      "frame-ancestors 'self' https://web.telegram.org",
    );
  }
});
