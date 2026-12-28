import { main } from "./helpers/main";
import { loginAs } from "./helpers/auth";
import { prisma } from "./helpers/db";
import { expect, test } from "./fixtures";

test("superadmin creates a place and edits it", async ({ page, seed: _ }) => {
  await loginAs(page, "testsuperadmin");
  await page.goto("/admin");
  await main(page).getByTestId("admin-add-place").click();
  await main(page).getByLabel("Название").fill("New Club");
  await page.getByRole("button", { name: "Сохранить" }).click();
  // The timezone has no default, so the form stays open.
  await expect(page).toHaveURL(/\/admin\/places\/new$/);
  const timezone = main(page).getByRole("combobox", { name: "Часовой пояс" });
  await timezone.fill("tbil");
  await page.getByRole("option", { name: "Asia/Tbilisi" }).click();
  await expect(timezone).toHaveValue("Asia/Tbilisi");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const place = await prisma.place.findUniqueOrThrow({
    where: { name: "New Club" },
  });
  expect(place.timezone).toBe("Asia/Tbilisi");

  await page.locator(`a[href="/admin/places/${place.id}/edit"]`).click();
  await expect(
    main(page).getByRole("combobox", { name: "Часовой пояс" }),
  ).toHaveValue("Asia/Tbilisi");
  await main(page)
    .getByLabel("Ссылка на карту")
    .fill("https://maps.app.goo.gl/x");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect
    .poll(
      async () =>
        (await prisma.place.findUniqueOrThrow({ where: { id: place.id } }))
          .location,
    )
    .toBe("https://maps.app.goo.gl/x");
});

test("leaving a changed form by its breadcrumbs asks first", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testsuperadmin");
  const form = `/admin/places/${seed.place.id}/edit`;
  await page.goto(form);
  const name = main(page).getByLabel("Название");
  await name.fill("Unsaved");
  const crumb = main(page).getByRole("link", { name: seed.place.name });

  page.once("dialog", (dialog) => dialog.dismiss());
  await crumb.click();
  await expect(page).toHaveURL(form);
  await expect(name).toHaveValue("Unsaved");

  page.once("dialog", (dialog) => dialog.accept());
  await crumb.click();
  await expect(page).toHaveURL(`/admin/places/${seed.place.id}/calendar`);
  await main(page).getByRole("link", { name: "Админ", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("typed timezone text that was not picked blocks saving", async ({
  page,
  seed: _,
}) => {
  await loginAs(page, "testsuperadmin");
  await page.goto("/admin/places/new");
  await main(page).getByLabel("Название").fill("New Club");
  const timezone = main(page).getByRole("combobox", { name: "Часовой пояс" });
  const save = page.getByRole("button", { name: "Сохранить" });

  // Nothing picked yet.
  await timezone.pressSequentially("tbil");
  await save.click();
  await expect(page.locator("input:invalid")).toHaveAccessibleName(
    "Часовой пояс",
  );
  await expect(page).toHaveURL(/\/admin\/places\/new$/);

  // A picked zone, then other text typed over it.
  await main(page).getByLabel("Название").click();
  await timezone.fill("Tbilisi");
  await page.getByRole("option", { name: "Asia/Tbilisi" }).click();
  await timezone.fill("Europe/Moscow");
  await save.click();
  await expect(page).toHaveURL(/\/admin\/places\/new$/);
  expect(await prisma.place.count({ where: { name: "New Club" } })).toBe(0);

  // Leaving the field restores the picked zone, which can be saved.
  await main(page).getByLabel("Название").click();
  await expect(timezone).toHaveValue("Asia/Tbilisi");
  await save.click();
  await expect(page).toHaveURL(/\/admin$/);
});

test("the timezone is locked while events are upcoming", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testsuperadmin");
  await page.goto(`/admin/places/${seed.place.id}/edit`);
  await expect(
    main(page).getByRole("combobox", { name: "Часовой пояс" }),
  ).toBeDisabled();
});

test("a place admin cannot open the place form", async ({ page, seed }) => {
  await loginAs(page, "testadmin");
  await expect(main(page).getByTestId("admin-add-place")).toHaveCount(0);
  for (const path of ["new", `${seed.place.id}/edit`]) {
    await page.goto(`/admin/places/${path}`);
    await expect(page).toHaveURL(/\/admin$/);
  }
  await expect(main(page).getByTestId("admin-add-place")).toHaveCount(0);
  await expect(main(page).getByTestId("admin-edit-place")).toHaveCount(0);
});

test("a super-admin archives, restores and deletes places", async ({
  page,
  seed,
}) => {
  await prisma.place.create({ data: { name: "Mistake" } });
  let typed = "";
  page.on("dialog", (dialog) => dialog.accept(typed));
  await loginAs(page, "testsuperadmin");
  await page.goto("/admin");
  const archive = main(page).getByRole("button", {
    name: "Убрать место в архив",
  });
  const remove = main(page).getByRole("button", { name: "Удалить место" });

  await expect(remove).toHaveCount(2);
  await remove.last().click();
  await expect(main(page).getByText("Mistake")).toHaveCount(0);

  await archive.click();
  await expect(page.getByText(/Сначала выключите шаблоны/)).toBeVisible();
  await prisma.event.updateMany({ data: { status: "CANCELLED" } });
  await prisma.eventTemplate.updateMany({ data: { enabled: false } });
  await archive.click();
  const archived = main(page).getByRole("region", { name: "В архиве" });
  await expect(archived.getByText(seed.place.name)).toBeVisible();
  const calendar = await page.request.get(`/places/${seed.place.id}/calendar`);
  expect(calendar.status()).toBe(404);

  // Toasts cover the icon buttons, so a pointer click waits out the test.
  await archived
    .getByRole("button", { name: "Вернуть место из архива" })
    .press("Enter");
  await expect(main(page).getByTestId("admin-calendar-link")).toContainText(
    seed.place.name,
  );

  // It has events, so deleting it takes its name. Notifications may cover
  // the button by now, so press it from the keyboard.
  typed = "Other";
  await remove.press("Enter");
  await expect(page.getByText(/Название не совпадает/)).toBeVisible();
  expect(await prisma.place.count()).toBe(1);
  typed = seed.place.name;
  await remove.press("Enter");
  await expect(main(page).getByTestId("admin-empty")).toBeVisible();
  expect(await prisma.place.count()).toBe(0);
});
