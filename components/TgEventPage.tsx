"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { NextIntlClientProvider, useLocale, useTranslations } from "next-intl";
import { Box, Spinner, VStack } from "@chakra-ui/react";
import { ApiError } from "@budu/api-client";
import { Heading, Text } from "@/ui/index";
import ParticipantLists from "@/components/ParticipantLists";
import RegistrationCta from "@/components/RegistrationCta";
import { createTgEventsApi, type TgEventState } from "@/lib/api";
import { canRegisterNow } from "@/lib/util";
import type { Registration } from "@/types/model";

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
export default function TgEventPage({
  eventId,
  messages,
}: {
  eventId: string;
  messages: TgMessages;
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
    return <Loading />;
  }
  return (
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <TgEvent eventId={eventId} />
    </NextIntlClientProvider>
  );
}

function Loading() {
  return (
    <Box p={8} textAlign="center">
      <Spinner />
    </Box>
  );
}

function confirmInTelegram(text: string): Promise<boolean> {
  const tg = window.Telegram?.WebApp;
  if (!tg?.showConfirm || !tg.isVersionAtLeast?.("6.2")) {
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => tg.showConfirm?.(text, resolve));
}

const ERROR_KEYS: Record<string, string> = {
  UNAUTHORIZED: "session_expired",
  EVENT_NOT_FOUND: "not_found",
  EVENT_CANCELLED: "cancelled",
  REGISTRATION_WINDOW_CLOSED: "window_closed",
  EVENT_AND_RESERVE_FULL: "full",
};

function TgEvent({ eventId }: { eventId: string }) {
  const t = useTranslations("mini_app");
  const locale = useLocale();
  const [state, setState] = useState<TgEventState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const initData = window.Telegram?.WebApp?.initData ?? "";

  const describe = useCallback(
    (err: unknown, fallback: "load_failed" | "unconfirmed") => {
      const key = err instanceof ApiError && err.code && ERROR_KEYS[err.code];
      return t(key || fallback);
    },
    [t],
  );

  useEffect(() => {
    if (!initData) {
      setError(t("open_in_telegram"));
      return;
    }
    createTgEventsApi(initData)
      .get(eventId)
      .then(setState, (err) => setError(describe(err, "load_failed")));
  }, [eventId, initData, t, describe]);

  if (!state) {
    return error ? <ErrorText>{error}</ErrorText> : <Loading />;
  }

  const { event, participants, userId, myStatus } = state;
  const count = (status: string) =>
    participants.filter((p) => p.status === status).length;
  const confirmedCount = count("CONFIRMED");
  const reservedCount = count("RESERVED");
  const regs = participants.map((p) => ({
    ...p,
    id: p.userId,
    user: { name: p.displayName },
  })) as Registration[];

  const change = (action: "register" | "unregister") =>
    startTransition(async () => {
      if (
        action === "unregister" &&
        !(await confirmInTelegram(t("confirm_cancel")))
      ) {
        return;
      }
      const api = createTgEventsApi(initData);
      setError(null);
      try {
        setState(await api[action](eventId));
      } catch (err) {
        setError(describe(err, "unconfirmed"));
        // The change may have been saved, or someone else took the place.
        await api.get(eventId).then(setState, () => {});
      }
    });

  const when = new Date(event.startAt).toLocaleString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: event.placeTimezone,
  });

  return (
    <Box p={4} maxW="md" mx="auto">
      <VStack align="stretch" gap={4}>
        <Box>
          <Heading size="md">{event.title}</Heading>
          <Text muted fontSize="sm">
            {event.placeName} · {when}
          </Text>
          {event.capacity != null && (
            <Text fontSize="sm" pt={1}>
              {t("places", {
                taken: confirmedCount,
                capacity: event.capacity,
              })}
            </Text>
          )}
        </Box>

        {error && <ErrorText>{error}</ErrorText>}
        {event.status === "CANCELLED" ? (
          <Text fontWeight="semibold" color="red.500">
            {t("cancelled")}
          </Text>
        ) : (
          <RegistrationCta
            stableLabels
            timezone={event.placeTimezone}
            startAt={event.startAt}
            state={{
              regs,
              setRegs: () => {},
              confirmedCount,
              reservedCount,
              myReg: myStatus
                ? regs.find((r) => r.userId === userId)
                : undefined,
              canReg: canRegisterNow(event.startAt),
              confirmedFull: confirmedCount >= (event.capacity ?? Infinity),
              reserveFull: reservedCount >= (event.reserveCapacity ?? Infinity),
              isPending,
              register: () => change("register"),
              unregister: () => change("unregister"),
            }}
          />
        )}

        <ParticipantLists
          participants={regs}
          highlightUserId={userId ?? undefined}
          maxH="none"
        />
      </VStack>
    </Box>
  );
}

function ErrorText({ children }: { children: string }) {
  return (
    <Text color="red.500" p={2} role="alert" data-testid="mini-app-error">
      {children}
    </Text>
  );
}
