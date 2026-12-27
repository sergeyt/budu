import { expect, test } from "./fixtures";
import { loginAs } from "./helpers/auth";
import { addTables, dayAhead } from "./helpers/booking";
import { makeUser } from "../test/helpers/factories";
import { prisma } from "./helpers/db";
import { main } from "./helpers/main";
import { E2E_PLAYER } from "./helpers/seed";
import { openInTelegram } from "./helpers/telegram";

test("a visitor signs in, books a table and cancels it", async ({
  page,
  seed,
}) => {
  await addTables(seed.place.id, 2, true);
  const date = dayAhead(3);
  await page.goto(`/places/${seed.place.id}/calendar`);
  await main(page).getByRole("link", { name: "Бронь" }).click();
  await main(page).getByLabel("День", { exact: true }).fill(date);
  await main(page)
    .getByRole("button", { name: /^11:00/ })
    .click();
  await page.getByRole("link", { name: "Войти, чтобы забронировать" }).click();

  await page.getByTestId("signin-username").fill(E2E_PLAYER.username);
  await page.getByTestId("signin-password").fill(E2E_PLAYER.password);
  await page.getByTestId("signin-submit").click();
  await expect(page).toHaveURL(`/places/${seed.place.id}/booking`);

  await main(page).getByLabel("День", { exact: true }).fill(date);
  const slot = main(page).getByRole("button", { name: /^11:00/ });
  await expect(slot).toContainText("2 стола свободно");
  await slot.click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Стол 2" }).click();
  await drawer.getByLabel("Комментарий").fill("с Нино");
  await drawer.getByRole("button", { name: "Забронировать" }).click();
  await expect(main(page).getByRole("status")).toContainText("Стол 2");
  await expect(slot).toContainText("1 стол свободен");
  expect(
    await prisma.booking.findFirstOrThrow({ include: { resource: true } }),
  ).toMatchObject({
    user_id: seed.testuser.id,
    note: "с Нино",
    start_at: new Date(`${date}T11:00+03:00`),
    resource: { name: "Стол 2" },
  });

  await main(page).getByRole("status").getByRole("link").click();
  const booking = main(page).getByRole("group", { name: /^Стол 2/ });
  await expect(booking).toContainText("11:00–12:00");
  page.on("dialog", (d) => d.accept());
  await booking.getByRole("button", { name: "Отменить" }).click();
  await expect(
    main(page).getByText("У вас нет предстоящих броней и событий."),
  ).toBeVisible();
  expect(await prisma.booking.count({ where: { status: "ACTIVE" } })).toBe(0);
});

test("a table taken meanwhile is reported and shown as taken", async ({
  page,
  seed,
}) => {
  const [only] = await addTables(seed.place.id, 1, true);
  const date = dayAhead(3);
  await loginAs(page, "testuser");
  await page.goto(`/places/${seed.place.id}/booking`);
  await main(page).getByLabel("День", { exact: true }).fill(date);
  const slot = main(page).getByRole("button", { name: /^12:00/ });
  await slot.click();
  await prisma.booking.create({
    data: {
      resource_id: only.id,
      type: "STAFF",
      note: "Secret Name",
      start_at: new Date(`${date}T12:00+03:00`),
      end_at: new Date(`${date}T13:00+03:00`),
    },
  });
  const reload = page.waitForResponse(/\/slots\?/);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Забронировать" })
    .click();
  await expect(main(page).getByRole("alert")).toContainText("только что");
  await expect(slot).toBeDisabled();
  expect(await (await reload).text()).not.toContain("Secret Name");
});

test("my bookings show events too, and too late is explained", async ({
  page,
  seed,
}) => {
  const [first] = await addTables(seed.place.id, 1, true);
  await prisma.registration.create({
    data: { user_id: seed.testuser.id, event_id: seed.event.id },
  });
  const start = new Date(Date.now() + 90 * 60_000);
  await prisma.booking.create({
    data: {
      resource_id: first.id,
      type: "PLAYER",
      user_id: seed.testuser.id,
      start_at: start,
      end_at: new Date(start.getTime() + 60 * 60_000),
    },
  });
  await loginAs(page, "testuser");
  await main(page).getByRole("link", { name: "Мои брони" }).click();
  const late = main(page).getByRole("group", { name: /^Стол 1/ });
  await expect(late).toContainText("Свяжитесь с клубом");
  await expect(late.getByRole("button")).toHaveCount(0);

  const event = main(page).getByRole("group", { name: /^E2E Session/ });
  page.on("dialog", (d) => d.accept());
  await event.getByRole("button", { name: "Отменить" }).click();
  await expect(event).toHaveCount(0);
  await expect.poll(() => prisma.registration.count()).toBe(0);
});

test("no booking tab while the place's booking is off", async ({
  page,
  seed,
}) => {
  await page.goto(`/places/${seed.place.id}/calendar`);
  await expect(
    main(page).getByRole("link", { name: "Календарь" }),
  ).toBeVisible();
  await expect(main(page).getByRole("link", { name: "Бронь" })).toHaveCount(0);
  await page.goto(`/places/${seed.place.id}/booking`);
  await expect(main(page).getByText(/Онлайн-бронь здесь/)).toBeVisible();
});

test("the calendar shows own bookings and times without free tables", async ({
  page,
  seed,
}) => {
  const [first, second] = await addTables(seed.place.id, 2, true);
  const date = dayAhead(1);
  const other = await makeUser({ name: "Nino" });
  await prisma.booking.createMany({
    data: [
      { resource_id: first.id, user_id: seed.testuser.id },
      { resource_id: second.id, user_id: other.id },
    ].map((booking) => ({
      ...booking,
      start_at: new Date(`${date}T10:00+03:00`),
      end_at: new Date(`${date}T11:00+03:00`),
    })),
  });
  await loginAs(page, "testuser");
  await page.goto(`/places/${seed.place.id}/calendar`);
  if (date.endsWith("-01")) {
    await page
      .locator(".sx__forward-backward-navigation button")
      .last()
      .click();
  }
  const items = page.locator(".sx__event");
  await expect(
    items.filter({ hasText: "Нет свободных столов" }).first(),
  ).toBeVisible();
  await expect(items.filter({ hasText: "Nino" })).toHaveCount(0);
  await items.filter({ hasText: "Ваша бронь: Стол 1" }).first().click();
  await expect(page).toHaveURL(`/places/${seed.place.id}/my`);
});

test.describe("in Telegram", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("a player books and cancels in the Mini App", async ({ page, seed }) => {
    await addTables(seed.place.id, 2, true);
    await openInTelegram(page, `/tg/calendar?place=${seed.place.id}`, "en");
    await page.getByRole("link", { name: "Booking", exact: true }).click();
    await page.getByLabel("Day", { exact: true }).fill(dayAhead(3));
    await page.getByRole("button", { name: /^10:00/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Book", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Booked: Стол 1");
    expect(
      await prisma.booking.findFirstOrThrow({ include: { user: true } }),
    ).toMatchObject({ user: { telegram_user_id: 7000000009n } });

    await page.getByRole("status").getByRole("link").click();
    await page
      .getByRole("group", { name: /^Стол 1/ })
      .getByRole("button", { name: "Cancel" })
      .click();
    await expect(
      page.getByText("You have no bookings or events ahead."),
    ).toBeVisible();
    expect(await prisma.booking.count({ where: { status: "ACTIVE" } })).toBe(0);
  });
});
