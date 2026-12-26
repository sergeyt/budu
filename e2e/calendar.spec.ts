import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";

test("public calendar deep-link opens the event drawer for a signed-out visitor", async ({
  page,
  seed,
}) => {
  await page.goto(`/places/${seed.place.id}/calendar?event=${seed.event.id}`);
  await expect(page.getByTestId("place-calendar-name")).toHaveText(
    seed.place.name,
  );
  await expect(page.getByTestId("event-drawer")).toBeVisible();
  await expect(page.getByTestId("sign-in-to-register")).toBeVisible();
});

test("testuser can register from the public calendar drawer", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testuser");
  await page.goto(`/places/${seed.place.id}/calendar?event=${seed.event.id}`);
  await expect(page.getByTestId("event-drawer")).toBeVisible();
  await expect(page.getByTestId("registration-cta")).toBeVisible();
  await page.getByTestId("registration-cta").click();
  await expect(page.getByTestId("registration-status")).toBeVisible();
});

test("the calendar shows events on opening and after moving between months", async ({
  page,
  seed,
}) => {
  await page.goto(`/places/${seed.place.id}/calendar`);
  const event = page.locator(".sx__event", { hasText: seed.event.title });
  await expect(event.first()).toBeVisible();

  const [previous, next] = await page
    .locator(".sx__forward-backward-navigation button")
    .all();
  const loaded = page.waitForResponse(
    (r) => r.url().includes("/calendar/events?") && r.ok(),
  );
  await next.click();
  await loaded;
  await previous.click();
  await event.first().click();
  await expect(page.getByTestId("event-drawer")).toBeVisible();
});

test("a loader shows while events and event details are fetched", async ({
  page,
  seed,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/calendar/events**", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/places/${seed.place.id}/calendar?event=${seed.event.id}`);
  const drawer = page.getByTestId("event-drawer");
  await expect(drawer.getByTestId("loading")).toBeVisible();
  await expect(page.locator(".sx-calendar-wrap")).toHaveAttribute(
    "aria-busy",
    "true",
  );

  release();
  await expect(drawer.getByTestId("sign-in-to-register")).toBeVisible();
  await expect(page.getByTestId("loading")).toHaveCount(0);
});

test("the drawer says so when an event can't be loaded", async ({
  page,
  seed,
}) => {
  await page.route(`**/calendar/events/${seed.event.id}`, (route) =>
    route.abort(),
  );
  await page.goto(`/places/${seed.place.id}/calendar?event=${seed.event.id}`);
  const drawer = page.getByTestId("event-drawer");
  await expect(drawer.getByRole("alert")).toBeVisible();
  await expect(drawer.getByTestId("loading")).toHaveCount(0);
});
