import { main } from "./helpers/main";
import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";
import { prisma } from "./helpers/db";
import { placeDate } from "./helpers/booking";

test("unauthenticated /admin redirects home", async ({ page, seed: _seed }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("signin-telegram")).toBeVisible();
});

test("testuser sees an empty admin place list", async ({
  page,
  seed: _seed,
}) => {
  await loginAs(page, "testuser");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(main(page).getByTestId("admin-empty")).toBeVisible();
});

test("testadmin sees their place and can create a template", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(main(page).getByTestId("admin-calendar-link")).toContainText(
    seed.place.name,
  );

  await main(page).getByTestId("admin-templates-link").click();
  await expect(
    page.getByRole("heading", { name: "Новый шаблон" }),
  ).toBeVisible();
  await main(page).getByLabel("Название").fill("E2E Weekly");
  await main(page).getByLabel("Текст анонса").fill("Возьмите сменку");
  await page.getByRole("button", { name: "Каждый день" }).click();
  await page.getByRole("button", { name: "Вс", exact: true }).click();
  await main(page).getByLabel("Анонс до начала").fill("1d 30m");
  await page.getByRole("button", { name: "Создать" }).click();
  await expect(main(page).getByText("E2E Weekly")).toBeVisible();
  await expect(main(page).getByText("анонс за 1д 30м")).toBeVisible();

  const saved = () =>
    prisma.eventTemplate.findFirstOrThrow({
      where: { title: "E2E Weekly" },
      select: {
        description: true,
        days_of_week: true,
        announce_offset_minutes: true,
      },
    });
  expect(await saved()).toEqual({
    description: "Возьмите сменку",
    days_of_week: [1, 2, 3, 4, 5, 6],
    announce_offset_minutes: 1470,
  });

  await page.getByRole("button", { name: "Изменить" }).click();
  await main(page).getByLabel("Анонс до начала").fill("скоро");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await main(page).getByLabel("Анонс до начала").fill("2д");
  await main(page).getByLabel("Текст анонса").fill("Вход со двора");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(main(page).getByText("анонс за 2д")).toBeVisible();
  expect(await saved()).toMatchObject({
    description: "Вход со двора",
    announce_offset_minutes: 2880,
  });
});

test("testadmin can cancel an event from the calendar drawer", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(main(page).getByTestId("event-drawer")).toBeVisible();
  await page.getByRole("button", { name: "Отменить событие" }).click();
  await page
    .getByPlaceholder("Причина (увидят игроки)")
    .fill("e2e cancel reason");
  await page.getByRole("button", { name: "Подтвердить отмену" }).click();

  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(main(page).getByTestId("event-drawer")).toBeVisible();
  await expect(main(page).getByText("Событие отменено")).toBeVisible();
  await expect(main(page).getByText("e2e cancel reason")).toBeVisible();
});

test("testadmin can add places from the calendar drawer", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await page.getByRole("button", { name: "Изменить" }).click();
  await main(page).getByLabel("Количество мест").fill("24");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect
    .poll(async () => {
      const event = await prisma.event.findUnique({
        where: { id: seed.event.id },
      });
      return event?.capacity;
    })
    .toBe(24);
});

test("saving a new title keeps places changed by another admin", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await page.getByRole("button", { name: "Изменить" }).click();
  await expect(main(page).getByLabel("Количество мест")).toBeVisible();
  await prisma.event.update({
    where: { id: seed.event.id },
    data: { capacity: 30 },
  });

  await page.getByPlaceholder("Название").fill("Renamed event");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect
    .poll(() =>
      prisma.event.findUnique({
        where: { id: seed.event.id },
        select: { title: true, capacity: true },
      }),
    )
    .toEqual({ title: "Renamed event", capacity: 30 });
});

test("adding places keeps text changed by another admin", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  const drawer = page.getByTestId("event-drawer");
  await drawer.getByRole("button", { name: "Изменить" }).click();
  await expect(drawer.getByLabel("Количество мест")).toBeVisible();
  const text = { title: "New title", description: "New description" };
  await prisma.event.update({ where: { id: seed.event.id }, data: text });

  await drawer.getByLabel("Количество мест").fill("24");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect
    .poll(() =>
      prisma.event.findUnique({
        where: { id: seed.event.id },
        select: { title: true, description: true, capacity: true },
      }),
    )
    .toEqual({ ...text, capacity: 24 });
});

test("a mistyped number of places doesn't remove the limit", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  const drawer = page.getByTestId("event-drawer");
  await drawer.getByRole("button", { name: "Изменить" }).click();
  const places = drawer.getByLabel("Количество мест");
  await places.clear();
  await places.pressSequentially("1e999");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("целое число от 0")).toBeVisible();
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: seed.event.id },
  });
  expect(event.capacity).toBe(10);

  await page.goto(`/admin/places/${seed.place.id}/templates`);
  await main(page).getByLabel("Название").fill("Mistyped");
  await main(page).locator('[name="capacity"]').pressSequentially("1e999");
  await page.getByRole("button", { name: "Создать" }).click();
  await expect(page.getByText("целое число от 0").first()).toBeVisible();
  expect(await prisma.eventTemplate.count()).toBe(0);
});

test("a template error moves focus to its field, and closing asks first", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(`/admin/places/${seed.place.id}/templates`);
  const title = main(page).getByLabel("Название");
  await page.getByRole("button", { name: "Создать" }).click();
  await expect(title).toBeFocused();

  await title.fill("Unsaved");
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(title).toHaveValue("Unsaved");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Отмена" }).click();
  await expect(title).toHaveCount(0);
});

test("the calendar shows an event's new title and cancellation at once", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  const date = placeDate(seed.event.start_at);
  await page.goto(`/admin/places/${seed.place.id}/calendar?date=${date}`);
  const drawer = page.getByTestId("event-drawer");
  const events = page.locator(".sx__event");
  await events.filter({ hasText: seed.event.title }).first().click();

  await drawer.getByRole("button", { name: "Изменить" }).click();
  await drawer.getByLabel("Название").fill("Renamed Session");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  const renamed = events.filter({ hasText: "Renamed Session" }).first();
  await expect(renamed).toBeVisible();
  await expect(events.filter({ hasText: seed.event.title })).toHaveCount(0);

  const color = () =>
    renamed.evaluate((el) => getComputedStyle(el).backgroundColor);
  const scheduled = await color();
  await drawer.getByRole("button", { name: "Отменить событие" }).click();
  await drawer
    .getByPlaceholder("Причина (увидят игроки)")
    .fill("e2e cancel reason");
  await drawer.getByRole("button", { name: "Подтвердить отмену" }).click();
  await expect(drawer).toBeHidden();
  await expect.poll(color).not.toBe(scheduled);
});

test("the calendar shows an event earlier than its usual hours", async ({
  page,
  seed,
}) => {
  const start = new Date("2030-01-02T00:30+03:00");
  await prisma.event.update({
    where: { id: seed.event.id },
    data: { start_at: start },
  });
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?date=${placeDate(start)}`,
  );
  await expect(
    page.locator(".sx__event").filter({ hasText: seed.event.title }),
  ).toBeVisible();
});

test("an admin moves an event to another time", async ({ page, seed }) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  const drawer = page.getByTestId("event-drawer");
  await drawer.getByRole("button", { name: "Изменить" }).click();
  await drawer.getByLabel("Начало").fill("2020-01-01T19:00");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("Выберите время в будущем.")).toBeVisible();

  await drawer.getByLabel("Начало").fill("2030-01-02T19:30");
  await drawer.getByRole("button", { name: "Сохранить" }).click();
  await expect(drawer.getByText(/2 янв.*2030.*19:30/)).toBeVisible();
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: seed.event.id },
  });
  expect(event.start_at.toISOString()).toBe("2030-01-02T16:30:00.000Z");
});
