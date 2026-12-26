import { loginAs } from "./helpers/auth";
import { prisma } from "./helpers/db";
import { expect, test } from "./fixtures";

test("superadmin creates a place and edits it", async ({ page, seed: _ }) => {
  await loginAs(page, "testsuperadmin");
  await page.goto("/admin");
  await page.getByTestId("admin-add-place").click();
  await page.getByLabel("Название").fill("New Club");
  await page.getByRole("button", { name: "Сохранить" }).click();
  // The timezone has no default, so the form stays open.
  await expect(page).toHaveURL(/\/admin\/places\/new$/);
  await page.getByLabel("Часовой пояс").selectOption("Asia/Tbilisi");
  await page.getByRole("button", { name: "Сохранить" }).click();
  await expect(page).toHaveURL(/\/admin$/);

  const place = await prisma.place.findUniqueOrThrow({
    where: { name: "New Club" },
  });
  expect(place.timezone).toBe("Asia/Tbilisi");

  await page.locator(`a[href="/admin/places/${place.id}/edit"]`).click();
  await page.getByLabel("Ссылка на карту").fill("https://maps.app.goo.gl/x");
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

test("the timezone is locked while events are upcoming", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testsuperadmin");
  await page.goto(`/admin/places/${seed.place.id}/edit`);
  await expect(page.getByLabel("Часовой пояс")).toBeDisabled();
});

test("a place admin cannot open the place form", async ({ page, seed }) => {
  await loginAs(page, "testadmin");
  await expect(page.getByTestId("admin-add-place")).toHaveCount(0);
  for (const path of ["new", `${seed.place.id}/edit`]) {
    await page.goto(`/admin/places/${path}`);
    await expect(page).toHaveURL(/\/admin$/);
  }
  await expect(page.getByTestId("admin-add-place")).toHaveCount(0);
  await expect(page.getByTestId("admin-edit-place")).toHaveCount(0);
});
