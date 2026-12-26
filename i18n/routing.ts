export const locales = ["ru", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "ru";

/** Remembers the language for visitors who are not signed in. */
export const LOCALE_COOKIE = "locale";

export function toLocale(value: string | null | undefined): Locale {
  return locales.find((l) => l === value) ?? defaultLocale;
}
