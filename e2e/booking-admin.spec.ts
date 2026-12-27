import type { Page } from "@playwright/test";
import { makeEvent, makeUser } from "../test/helpers/factories";
import { expect, test } from "./fixtures";
import { loginAs } from "./helpers/auth";
import { prisma } from "./helpers/db";
import { main } from "./helpers/main";

const PLACE_ZONE = "Europe/Moscow";

/** A day no weekly seed data touches, "YYYY-MM-DD" at the place. */
const dayAhead = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: PLACE_ZONE }).format(
    Date.now() + days * 86_400_000,
  );

const table = (page: Page, name: string) =>
  main(page).getByRole("group", { name, exact: true });

async function addTables(placeId: string, count: number) {
  await prisma.place.update({
    where: { id: placeId },
    data: {
      timezone: PLACE_ZONE,
      booking_hours: {
        create: {
          days_of_week: [1, 2, 3, 4, 5, 6, 7],
          opens_at: new Date("1970-01-01T10:00Z"),
          closes_at: new Date("1970-01-01T14:00Z"),
          slot_minutes: 60,
        },
      },
    },
  });
  return await prisma.resource.createManyAndReturn({
    data: Array.from({ length: count }, (_, i) => ({
      place_id: placeId,
      name: `Стол ${i + 1}`,
      sort_order: i + 1,
    })),
  });
}

test("an admin sets up tables, hours and limits", async ({ page, seed }) => {
  await loginAs(page, "testadmin");
  await page.goto("/admin");
  await main(page).getByTestId("admin-booking-link").click();
  await main(page)
    .getByRole("link", { name: "Настроить столы и часы" })
    .click();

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

  await main(page).getByLabel("Открытие").fill("12:00");
  await main(page).getByRole("button", { name: "90 мин" }).click();
  await main(page)
    .getByLabel("До какого момента игрок может отменить")
    .fill("2ч");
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

test("an admin writes down a phone booking and cancels a player's", async ({
  page,
  seed,
}) => {
  const [first] = await addTables(seed.place.id, 2);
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
  await page.goto(`/admin/places/${seed.place.id}/booking?date=${date}`);
  await expect(table(page, "Стол 1")).toContainText("Nino");

  await main(page)
    .getByRole("button", { name: "Забронировать: Стол 1, 11:00" })
    .click();
  const drawer = page.getByRole("dialog");
  await drawer.getByLabel("Для кого").fill("Дато, 555");
  // Someone already plays then: the refusal says who.
  await drawer.getByLabel("С", { exact: true }).fill(`${date}T10:30`);
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(drawer.getByRole("alert")).toContainText("Nino");
  await drawer.getByLabel("С", { exact: true }).fill(`${date}T11:00`);
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(table(page, "Стол 1")).toContainText("Дато, 555");
  await expect(
    main(page).getByRole("button", { name: "Забронировать: Стол 1, 11:00" }),
  ).toHaveCount(0);

  await table(page, "Стол 1")
    .getByRole("button", { name: "Отменить" })
    .first()
    .click();
  await drawer.getByLabel("Причина").fill("Протечка");
  await drawer.getByRole("button", { name: "Отменить бронь" }).click();
  await expect(table(page, "Стол 1")).not.toContainText("Nino");
  expect(
    await prisma.booking.findFirstOrThrow({ where: { user_id: player.id } }),
  ).toMatchObject({ status: "CANCELLED", cancel_reason: "Протечка" });
});

test("an admin closes all tables and opens them again", async ({
  page,
  seed,
}) => {
  await addTables(seed.place.id, 2);
  const date = dayAhead(3);
  await loginAs(page, "testadmin");
  await page.goto(`/admin/places/${seed.place.id}/booking?date=${date}`);

  await main(page).getByRole("button", { name: "+ Добавить бронь" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("button", { name: "Закрыть столы" }).click();
  await drawer.getByRole("button", { name: "Все столы" }).click();
  await drawer.getByLabel("Причина").fill("Ремонт");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(table(page, "Стол 1")).toContainText("Ремонт");
  await expect(table(page, "Стол 2")).toContainText("Ремонт");

  await table(page, "Стол 1").getByRole("button", { name: "Открыть" }).click();
  await drawer.getByRole("button", { name: "Открыть" }).click();
  await expect(table(page, "Стол 1")).not.toContainText("Ремонт");
  await expect(table(page, "Стол 2")).not.toContainText("Ремонт");
});

test("an event takes every table and shows bookings it overlaps", async ({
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
  await page.goto(`/admin/places/${seed.place.id}/booking?date=${date}`);
  await expect(main(page).getByText(/Кубок/)).toBeVisible();
  await expect(main(page).getByRole("alert")).toContainText("Лия");
  await expect(
    main(page).getByRole("button", { name: /Забронировать: .* 12:00/ }),
  ).toHaveCount(0);
  await expect(
    main(page).getByRole("button", { name: /Забронировать: .* 13:00/ }),
  ).toBeVisible();
});

test("a player can't open a place's booking pages", async ({ page, seed }) => {
  await loginAs(page, "testuser");
  for (const path of ["booking", "booking/settings"]) {
    await page.goto(`/admin/places/${seed.place.id}/${path}`);
    await expect(page).toHaveURL(/\/admin\/?$/);
  }
});
