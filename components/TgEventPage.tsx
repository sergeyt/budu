"use client";

import { useEffect, useState, useTransition } from "react";
import NextLink from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Box, VStack } from "@chakra-ui/react";
import { Heading, Link, Loading, Text } from "@/ui/index";
import ParticipantLists from "@/components/ParticipantLists";
import RegistrationCta from "@/components/RegistrationCta";
import TgEventAdmin from "@/components/TgEventAdmin";
import TgShell, {
  errorKey,
  TgError,
  type TgMessages,
  useInitData,
} from "@/components/TgShell";
import { createTgApi, type TgEventState } from "@/lib/api";
import { canRegisterNow } from "@/lib/util";
import type { Registration } from "@/types/model";

export default function TgEventPage({
  eventId,
  messages,
}: {
  eventId: string;
  messages: TgMessages;
}) {
  return (
    <TgShell messages={messages}>
      <TgEvent eventId={eventId} />
    </TgShell>
  );
}

function confirmInTelegram(text: string): Promise<boolean> {
  const tg = window.Telegram?.WebApp;
  if (!tg?.showConfirm || !tg.isVersionAtLeast?.("6.2")) {
    return Promise.resolve(window.confirm(text));
  }
  return new Promise((resolve) => tg.showConfirm?.(text, resolve));
}

function TgEvent({ eventId }: { eventId: string }) {
  const t = useTranslations("mini_app");
  const locale = useLocale();
  const { initData, missing } = useInitData();
  const [state, setState] = useState<TgEventState | null>(null);
  const [error, setError] = useState<string | null>(missing);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!initData) {
      return;
    }
    createTgApi(initData)
      .get(eventId)
      .then(setState, (err) => setError(t(errorKey(err, "load_failed"))));
  }, [eventId, initData, t]);

  if (!state) {
    return error ? <TgError>{error}</TgError> : <Loading />;
  }

  const { event, participants, user_id: userId, myStatus, canEdit } = state;
  const count = (status: string) =>
    participants.filter((p) => p.status === status).length;
  const confirmedCount = count("CONFIRMED");
  const reservedCount = count("RESERVED");
  const regs = participants.map((p) => ({
    ...p,
    id: p.user_id,
    user: { name: p.display_name },
  })) as Registration[];

  const change = (action: "register" | "unregister") =>
    startTransition(async () => {
      if (
        action === "unregister" &&
        !(await confirmInTelegram(t("confirm_cancel")))
      ) {
        return;
      }
      const api = createTgApi(initData);
      setError(null);
      try {
        setState(await api[action](eventId));
      } catch (err) {
        setError(t(errorKey(err, "unconfirmed")));
        // The change may have been saved, or someone else took the place.
        await api.get(eventId).then(setState, () => {});
      }
    });

  const when = new Date(event.start_at).toLocaleString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: event.place_timezone,
  });

  return (
    <Box p={4} maxW="md" mx="auto">
      <VStack align="stretch" gap={4}>
        <Link asChild alignSelf="start">
          <NextLink
            href={`/tg/calendar?place=${event.place_id}`}
            prefetch={false}
          >
            ← {t("calendar")}
          </NextLink>
        </Link>
        <Box>
          <Heading size="md">{event.title}</Heading>
          <Text muted fontSize="sm">
            {event.place_name} · {when}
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

        {event.description && (
          <Text whiteSpace="pre-wrap" wordBreak="break-word">
            {event.description}
          </Text>
        )}

        {error && <TgError>{error}</TgError>}
        {event.status === "CANCELLED" ? (
          <Text fontWeight="semibold" color="red.500">
            {t("cancelled")}
          </Text>
        ) : (
          <RegistrationCta
            stableLabels
            timezone={event.place_timezone}
            startAt={event.start_at}
            state={{
              regs,
              setRegs: () => {},
              confirmedCount,
              reservedCount,
              myReg: myStatus
                ? regs.find((r) => r.user_id === userId)
                : undefined,
              canReg: canRegisterNow(event.start_at),
              confirmedFull: confirmedCount >= (event.capacity ?? Infinity),
              reserveFull:
                reservedCount >= (event.reserve_capacity ?? Infinity),
              isPending,
              register: () => change("register"),
              unregister: () => change("unregister"),
            }}
          />
        )}

        {canEdit && event.status !== "CANCELLED" && (
          <TgEventAdmin
            event={event}
            onSave={async (changes) =>
              setState(await createTgApi(initData).update(eventId, changes))
            }
            onCancelEvent={async (reason) =>
              setState(await createTgApi(initData).cancelEvent(eventId, reason))
            }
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
