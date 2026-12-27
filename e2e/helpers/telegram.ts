import type { Page } from "@playwright/test";
import { signInitData } from "../../test/helpers/initData";

const BOT_TOKEN = "123:e2e";

/** Open a Mini App page as Telegram user 7000000009, "Nino". */
export async function openInTelegram(
  page: Page,
  path: string,
  language: string,
) {
  const user = { id: 7000000009, first_name: "Nino", language_code: language };
  await page.route("https://telegram.org/js/telegram-web-app.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
  await page.addInitScript(
    ({ initData, user }) => {
      Object.assign(window, {
        Telegram: {
          WebApp: {
            initData,
            initDataUnsafe: { user },
            ready() {},
            expand() {},
            isVersionAtLeast: () => true,
            showConfirm: (_text: string, done: (ok: boolean) => void) =>
              done(true),
          },
        },
      });
    },
    { initData: signInitData(BOT_TOKEN, user), user },
  );
  await page.goto(path);
}
