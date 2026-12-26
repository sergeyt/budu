import { loginAs } from "./helpers/auth";
import { expect, test } from "./fixtures";

test("a signed-in player cannot read a place's admin records", async ({
  page,
  seed,
}) => {
  await loginAs(page, "testuser");
  const res = await page.request.get(`/api/places/${seed.place.id}`);
  expect(res.status()).toBe(405);
  expect(await res.text()).not.toContain(seed.testadmin.email as string);
});
