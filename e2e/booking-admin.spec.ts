import type { Page } from "@playwright/test";
import { makeEvent, makeUser } from "../test/helpers/factories";
import { expect, test } from "./fixtures";
import { loginAs } from "./helpers/auth";
import { addTables, dayAhead } from "./helpers/booking";
import { prisma } from "./helpers/db";
import { main } from "./helpers/main";

const item = (page: Page, text: string | RegExp) =>
  page.locator(".sx__event", { hasText: text });

/** Click an empty time of the day shown, e.g. 11.5 = 11:30. */
async function clickTime(page: Page, date: string, hour: number) {
  const day = page.locator(`[data-time-grid-date="${date}"]`);
  await expect(day).toBeVisible();
  // `textContent` keeps the first hour. Schedule-X hides that label, and
  // `innerText` skips it.
  const shown = await page
    .locator(".sx__week-grid__hour-text")
    .evaluateAll((nodes) =>
      nodes.flatMap((node) => {
        const hour = Number(node.textContent?.match(/\d{1,2}/)?.[0]);
        return Number.isNaN(hour) ? [] : [hour];
      }),
    );
  const start = shown[0] ?? 0;
  const end = (shown.at(-1) ?? 23) + 1;
  const { width, height } = await day.evaluate((el) => ({
    width: el.clientWidth,
    height: el.clientHeight,
  }));
  const y = (height * (hour - start)) / (end - start);
  await day.click({ position: { x: width - 3, y } });
}

const block = (page: Page, name: string) =>
  main(page).getByRole("button", { name, exact: true });

test("an admin sets up tables, hours and limits", async ({ page, seed }) => {
  await loginAs(page, "testadmin");
  await page.goto("/admin");
  await main(page).getByTestId("admin-booking-link").click();
  await expect(main(page).getByTestId("page-title")).toHaveText("Столы и часы");

  await main(page).getByLabel("Сколько столов?").fill("0");
  await main(page).getByRole("button", { name: "Создать столы" }).click();
  await expect(main(page).getByText("Введите число от 1 до 50")).toBeVisible();
  await main(page).getByLabel("Сколько столов?").fill("3");
  await main(page).getByRole("button", { name: "Создать столы" }).click();
  await expect(main(page).getByLabel(/^Название стола/)).toHaveCount(3);

  await main(page).getByLabel("Название стола: Стол 3").fill("У окна");
  await main(page).getByRole("button", { name: "Сохранить название" }).click();
  await expect(main(page).getByLabel("Название стола: У окна")).toBeVisible();
  await main(page)
    .locator("label")
    .filter({ has: page.getByLabel("Стол 2: можно бронировать") })
    .click();
  await expect(
    main(page).getByLabel("Стол 2: можно бронировать"),
  ).not.toBeChecked();

  await block(page, "Пн 10:00–22:00").click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Каждый день" }).click();
  await drawer.getByLabel("Открытие").fill("12:00");
  await drawer.getByRole("button", { name: "90 мин" }).click();
  await drawer.getByRole("button", { name: "Готово" }).click();
  await main(page)
    .getByLabel("До какого момента игрок может отменить")
    .fill("2ч");
  // The form is long, but Save stays on screen.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(
    main(page).getByRole("button", { name: "Сохранить", exact: true }),
  ).toBeInViewport();
  await main(page)
    .getByRole("button", { name: "Сохранить", exact: true })
    .click();
  await expect(main(page).getByRole("status")).toHaveCount(0);
  await main(page).getByText("Игроки могут бронировать онлайн").click();
  await expect(
    main(page).getByLabel("Игроки могут бронировать онлайн"),
  ).toBeChecked();

  await expect
    .poll(() =>
      prisma.place.findUniqueOrThrow({
        where: { id: seed.place.id },
        select: {
          booking_enabled: true,
          booking_cancel_cutoff_minutes: true,
          booking_hours: { select: { opens_at: true, slot_minutes: true } },
          resources: {
            orderBy: { sort_order: "asc" },
            select: { name: true, active: true },
          },
        },
      }),
    )
    .toEqual({
      booking_enabled: true,
      booking_cancel_cutoff_minutes: 120,
      booking_hours: [
        { opens_at: new Date("1970-01-01T12:00Z"), slot_minutes: 90 },
      ],
      resources: [
        { name: "Стол 1", active: true },
        { name: "Стол 2", active: false },
        { name: "У окна", active: true },
      ],
    });
});

test("an admin sets weekend hours and a break on one day", async ({
  page,
  seed,
}) => {
  await addTables(seed.place.id, 1);
  await loginAs(page, "testadmin");
  await page.goto(`/admin/places/${seed.place.id}/booking/settings`);
  const drawer = page.getByRole("dialog");
  const done = drawer.getByRole("button", { name: "Готово" });

  await block(page, "Сб 10:00–14:00").click();
  await expect(drawer.getByRole("button", { name: "Сб, Вс" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await drawer.getByLabel("Закрытие").fill("20:00");
  await done.click();
  await expect(block(page, "Вс 10:00–20:00")).toBeVisible();
  await expect(block(page, "Пт 10:00–14:00")).toBeVisible();

  await main(page).getByRole("button", { name: "Добавить часы: Ср" }).click();
  await drawer.getByLabel("Открытие").fill("13:00");
  await drawer.getByLabel("Закрытие").fill("22:00");
  await done.click();
  await expect(drawer.getByRole("alert")).toContainText("пересекаются");
  await drawer.getByLabel("Открытие").fill("16:00");
  await done.click();
  await expect(block(page, "Ср 16:00–22:00")).toBeVisible();

  await main(page)
    .getByRole("button", { name: "Сохранить", exact: true })
    .click();
  const at = (time: string) => new Date(`1970-01-01T${time}Z`);
  await expect
    .poll(() =>
      prisma.bookingHours.findMany({
        where: { place_id: seed.place.id },
        orderBy: [{ days_of_week: "asc" }, { opens_at: "asc" }],
        select: { days_of_week: true, opens_at: true, closes_at: true },
      }),
    )
    .toEqual([
      {
        days_of_week: [1, 2, 3, 4, 5],
        opens_at: at("10:00"),
        closes_at: at("14:00"),
      },
      { days_of_week: [3], opens_at: at("16:00"), closes_at: at("22:00") },
      { days_of_week: [6, 7], opens_at: at("10:00"), closes_at: at("20:00") },
    ]);
});

test("an admin writes down a phone booking and cancels a player's", async ({
  page,
  seed,
}) => {
  const [first, second] = await addTables(seed.place.id, 2);
  const date = dayAhead(3);
  const player = await makeUser({ name: "Nino" });
  await prisma.booking.create({
    data: {
      resource_id: first.id,
      user_id: player.id,
      created_by_id: player.id,
      type: "PLAYER",
      start_at: new Date(`${date}T10:00+03:00`),
      end_at: new Date(`${date}T11:00+03:00`),
    },
  });
  await loginAs(page, "testadmin");
  // The address the bot links to.
  await page.goto(`/admin/places/${seed.place.id}/booking?date=${date}`);
  await expect(page).toHaveURL(
    `/admin/places/${seed.place.id}/calendar?date=${date}`,
  );
  await expect(item(page, "Стол 1 · Nino")).toBeVisible();

  await clickTime(page, date, 11.5);
  const drawer = page.getByRole("dialog");
  const from = drawer.getByLabel("С", { exact: true });
  await expect(from).toHaveValue(`${date}T11:00`);
  await expect(drawer.getByLabel("До", { exact: true })).toHaveValue(
    `${date}T12:00`,
  );
  await drawer.getByRole("button", { name: "Стол 1" }).click();
  await drawer.getByLabel("Для кого").fill("Дато, 555");
  // Someone already plays then: the refusal says who.
  await from.fill(`${date}T10:30`);
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(drawer.getByRole("alert")).toContainText("Nino");
  await from.fill(`${date}T11:00`);
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(item(page, "Стол 1 · Дато, 555")).toBeVisible();
  expect(
    await prisma.booking.count({ where: { resource_id: second.id } }),
  ).toBe(0);

  await item(page, "Nino").click();
  await drawer.getByLabel("Причина").fill("Протечка");
  await drawer.getByRole("button", { name: "Отменить бронь" }).click();
  await expect(item(page, "Nino")).toHaveCount(0);
  await expect(item(page, "Дато")).toBeVisible();
  expect(
    await prisma.booking.findFirstOrThrow({ where: { user_id: player.id } }),
  ).toMatchObject({ status: "CANCELLED", cancel_reason: "Протечка" });
});

test("a new booking starts on the day the calendar shows", async ({
  page,
  seed,
}) => {
  await addTables(seed.place.id, 1);
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?date=${dayAhead(3)}`,
  );
  await page.locator(".sx__forward-backward-navigation button").last().click();
  await expect(
    page.locator(`[data-time-grid-date="${dayAhead(4)}"]`),
  ).toBeVisible();
  const day = dayAhead(4);
  // Hour is a fraction of the 24h column; 12.5 hits the 12:00 slot (see 11.5 → 11:00).
  await clickTime(page, day, 12.5);
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByLabel("С", { exact: true })).toHaveValue(
    `${day}T12:00`,
  );
  await expect(drawer.getByLabel("До", { exact: true })).toHaveValue(
    `${day}T13:00`,
  );
});

test("an admin closes all tables and opens them one by one", async ({
  page,
  seed,
}) => {
  await addTables(seed.place.id, 2);
  const date = dayAhead(3);
  await loginAs(page, "testadmin");
  await page.goto(`/admin/places/${seed.place.id}/calendar?date=${date}`);

  await clickTime(page, date, 12);
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Закрыть столы" }).click();
  await drawer.getByRole("button", { name: "Все столы" }).click();
  await drawer.getByLabel("Причина").fill("Ремонт");
  await drawer.getByRole("button", { name: "Сохранить" }).click();

  await item(page, "Все столы · Ремонт").click();
  await drawer.getByText("Стол 1", { exact: true }).click();
  await drawer.getByRole("button", { name: "Открыть" }).click();
  await item(page, "Стол 1 · Ремонт").click();
  await drawer.getByRole("button", { name: "Открыть" }).click();
  await expect(item(page, "Ремонт")).toHaveCount(0);
});

test("the calendar shows bookings an event overlaps, and planned events", async ({
  page,
  seed,
}) => {
  const [first] = await addTables(seed.place.id, 1);
  const date = dayAhead(3);
  await makeEvent({
    place_id: seed.place.id,
    title: "Кубок",
    start_at: new Date(`${date}T12:00+03:00`),
  });
  await prisma.eventTemplate.create({
    data: {
      place_id: seed.place.id,
      title: "Лига",
      days_of_week: [1, 2, 3, 4, 5, 6, 7],
      local_time: new Date("1970-01-01T13:00Z"),
    },
  });
  await prisma.booking.create({
    data: {
      resource_id: first.id,
      type: "STAFF",
      note: "Лия",
      start_at: new Date(`${date}T12:00+03:00`),
      end_at: new Date(`${date}T13:00+03:00`),
    },
  });
  await loginAs(page, "testadmin");
  await page.goto(`/admin/places/${seed.place.id}/calendar?date=${date}`);
  await expect(item(page, "Кубок")).toBeVisible();

  await item(page, "Лия").click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("alert")).toContainText("проходит событие");
  await drawer.getByRole("button", { name: "Оставить" }).click();
  await expect(drawer).toBeHidden();

  await item(page, "Лига").click();
  await expect(page).toHaveURL(`/admin/places/${seed.place.id}/templates`);
});

test("a player can't open a place's booking pages", async ({ page, seed }) => {
  await loginAs(page, "testuser");
  for (const path of ["calendar", "booking", "booking/settings"]) {
    await page.goto(`/admin/places/${seed.place.id}/${path}`);
    await expect(page).toHaveURL(/\/admin\/?$/);
  }
});
