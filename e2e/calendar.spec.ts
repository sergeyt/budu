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

test("an opened event is in the address and closes with Back", async ({
  page,
  seed,
}) => {
  const calendar = `/places/${seed.place.id}/calendar`;
  const drawer = page.getByTestId("event-drawer");
  await page.goto(calendar);
  const event = page.locator(".sx__event", { hasText: seed.event.title });

  await event.first().click();
  await expect(drawer.getByTestId("sign-in-to-register")).toBeVisible();
  await expect(page).toHaveURL(`${calendar}?event=${seed.event.id}`);
  await page.goBack();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(calendar);

  await event.first().click();
  await expect(drawer.getByTestId("sign-in-to-register")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(calendar);
});

test("a slow answer for another month doesn't replace the current one", async ({
  page,
  seed,
}) => {
  await page.goto(`/places/${seed.place.id}/calendar`);
  const event = page.locator(".sx__event", { hasText: seed.event.title });
  await expect(event.first()).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/calendar/events?**", async (route) => {
    requests += 1;
    if (requests === 1) {
      await held;
      const response = await route.fetch();
      await route.fulfill({
        json: { ...(await response.json()), events: [] },
      });
    } else {
      await route.continue();
    }
  });
  const [previous, next] = await page
    .locator(".sx__forward-backward-navigation button")
    .all();
  const isRange = (r: { url(): string }) =>
    r.url().includes("/calendar/events?");
  const firstAsked = page.waitForRequest(isRange);
  await next.click();
  await firstAsked;
  const current = page.waitForResponse(isRange);
  await previous.click();
  await current;

  const stale = page.waitForResponse(isRange);
  release();
  await (await stale).finished();
  await page.waitForTimeout(300);
  await expect(event.first()).toBeVisible();
});
