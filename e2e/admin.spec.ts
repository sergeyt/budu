import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";
import { prisma } from "./helpers/db";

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
  await expect(page.getByTestId("admin-empty")).toBeVisible();
});

test("testadmin sees their place and can create a template", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.getByTestId("admin-calendar-link")).toContainText(
    seed.place.name,
  );

  await page.getByTestId("admin-templates-link").click();
  await expect(
    page.getByRole("heading", { name: "Новый шаблон" }),
  ).toBeVisible();
  await page.getByLabel("Название").fill("E2E Weekly");
  await page.getByRole("button", { name: "Каждый день" }).click();
  await page.getByRole("button", { name: "Вс", exact: true }).click();
  await page.getByLabel("Анонс до начала").fill("1d 30m");
  await page.getByRole("button", { name: "Создать" }).click();
  await expect(page.getByText("E2E Weekly")).toBeVisible();
  await expect(page.getByText("анонс за 1д 30м")).toBeVisible();

  const saved = () =>
    prisma.eventTemplate.findFirstOrThrow({
      where: { title: "E2E Weekly" },
      select: { daysOfWeek: true, announceOffsetMinutes: true },
    });
  expect(await saved()).toEqual({
    daysOfWeek: [1, 2, 3, 4, 5, 6],
    announceOffsetMinutes: 1470,
  });

  await page.getByRole("button", { name: "Изменить" }).click();
  await page.getByLabel("Анонс до начала").fill("скоро");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("Анонс до начала").fill("2д");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByText("анонс за 2д")).toBeVisible();
  expect((await saved()).announceOffsetMinutes).toBe(2880);
});

test("testadmin can cancel an event from the calendar drawer", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testadmin");
  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(page.getByTestId("event-drawer")).toBeVisible();
  await page.getByRole("button", { name: "Отменить событие" }).click();
  await page
    .getByPlaceholder("Причина (увидят игроки)")
    .fill("e2e cancel reason");
  await page.getByRole("button", { name: "Подтвердить отмену" }).click();

  await page.goto(
    `/admin/places/${seed.place.id}/calendar?event=${seed.event.id}`,
  );
  await expect(page.getByTestId("event-drawer")).toBeVisible();
  await expect(page.getByText("Событие отменено")).toBeVisible();
  await expect(page.getByText("e2e cancel reason")).toBeVisible();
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
  await page.getByLabel("Количество мест").fill("24");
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
  await expect(page.getByLabel("Количество мест")).toBeVisible();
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
