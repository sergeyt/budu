import type { Page } from "@playwright/test";

/**
 * The visible page. While an admin page streams in, React briefly keeps a
 * hidden copy of it outside `<main>`, which `page` lookups would also match.
 */
export const main = (page: Page) => page.locator("#main");
