"use client";

import { type ReactNode, useEffect, useState } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { ApiError } from "@budu/api-client";
import { Loading, Text } from "@/ui/index";

type TelegramWebApp = {
  initData: string;
  initDataUnsafe?: { user?: { language_code?: string } };
  ready: () => void;
  expand: () => void;
  isVersionAtLeast?: (version: string) => boolean;
  showConfirm?: (text: string, done: (ok: boolean) => void) => void;
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

type Locale = "ru" | "en";
// biome-ignore lint/suspicious/noExplicitAny: next-intl message tree
export type TgMessages = Record<Locale, any>;

/** Picks the player's Telegram language, which only the client knows. */
export default function TgShell({
  messages,
  children,
}: {
  messages: TgMessages;
  children: ReactNode;
}) {
  const [locale, setLocale] = useState<Locale | null>(null);

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    tg?.ready();
    tg?.expand();
    const code =
      tg?.initDataUnsafe?.user?.language_code ?? navigator.language ?? "";
    // Same rule as the bot (`bot/src/i18n.ts`).
    setLocale(code.toLowerCase().startsWith("ru") ? "ru" : "en");
  }, []);

  if (!locale) {
    // Labelled in the server's language until Telegram's is known.
    return <Loading />;
  }
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      {children}
    </NextIntlClientProvider>
  );
}

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: "session_expired",
  FORBIDDEN: "forbidden",
  PLACE_NOT_FOUND: "place_not_found",
  EVENT_NOT_FOUND: "not_found",
  EVENT_CANCELLED: "cancelled",
  START_IN_PAST: "start_in_past",
  EVENT_TIME_TAKEN: "time_taken",
  EVENT_TIME_BOOKED: "time_booked",
  REGISTRATION_WINDOW_CLOSED: "window_closed",
  EVENT_AND_RESERVE_FULL: "full",
};

/** Message key in `mini_app` for a failed request. */
export function errorKey<K extends string>(err: unknown, fallback: K) {
  const key = err instanceof ApiError && err.code && ERROR_KEYS[err.code];
  return key || fallback;
}

export function TgError({ children }: { children: string }) {
  return (
    <Text color="red.500" p={2} role="alert" data-testid="mini-app-error">
      {children}
    </Text>
  );
}

export function useInitData() {
  const t = useTranslations("mini_app");
  const initData = window.Telegram?.WebApp?.initData ?? "";
  return { initData, missing: initData ? null : t("open_in_telegram") };
}
