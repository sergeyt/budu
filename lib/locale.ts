import { getTranslations as getTranslationsImpl } from "next-intl/server";
import { defaultLocale, type Locale } from "@/i18n/routing";

/**
 * Translations for messages sent outside the page. Shared chats use the
 * default language; pass the recipient's `locale` for a private message.
 */
export async function getTranslations(
  _req: Request,
  namespace: string,
  locale: Locale = defaultLocale,
) {
  const t = await getTranslationsImpl({ locale, namespace });
  return t;
}
