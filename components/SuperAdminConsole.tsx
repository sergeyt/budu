"use client";

import { useState } from "react";
import type { User, Place } from "@/types/model";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { HStack, VStack } from "@chakra-ui/react";
import { LuCopy } from "react-icons/lu";
import IconAction from "@/components/IconAction";
import { Button, Text, Card, toast } from "@/ui/index";
import { api, type TelegramLinkResponse } from "@/lib/api";
import { ApiError } from "@budu/api-client";
import { SuperAdminGate } from "./Gate";

enum ActionType {
  REUSE_EVENT = "reuse_event",
  TELEGRAM_CHAT = "telegram_chat",
  TELEGRAM_ACCOUNT = "telegram_account",
}

type LinkResult = TelegramLinkResponse & {
  command: "/link" | "/link_account";
};

export function SuperAdminConsole({
  user,
  place,
}: {
  user: User;
  place: Place;
}) {
  const t = useTranslations("super_admin");
  const router = useRouter();
  const [linkResult, setLinkResult] = useState<LinkResult | null>(null);
  const [busy, setBusy] = useState<ActionType | null>(null);

  const onReuseEvent = async () => {
    setBusy(ActionType.REUSE_EVENT);
    try {
      await api.places.action(place.id, { type: "reuse_event" });
      toast.success({ title: t("reuse_done") });
      router.refresh();
    } catch (err) {
      toast.error({
        title: t("reuse_failed"),
        description: err instanceof ApiError ? err.message : String(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const onTelegramChatLink = async () => {
    setBusy(ActionType.TELEGRAM_CHAT);
    try {
      const resp = await api.places.action<TelegramLinkResponse>(place.id, {
        type: "telegram_link",
      });
      if (!resp?.code) {
        throw new Error("Server did not return a link code");
      }
      setLinkResult({ ...resp, command: "/link" });
    } catch (err) {
      toast.error({
        title: t("link_failed"),
        description: err instanceof ApiError ? err.message : String(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const onTelegramAccountLink = async () => {
    setBusy(ActionType.TELEGRAM_ACCOUNT);
    try {
      const resp = await api.me.telegramLink();
      if (!resp?.code) {
        throw new Error("Server did not return a link code");
      }
      setLinkResult({ ...resp, command: "/link_account" });
    } catch (err) {
      toast.error({
        title: t("link_failed"),
        description: err instanceof ApiError ? err.message : String(err),
      });
    } finally {
      setBusy(null);
    }
  };

  const copyCommand = async () => {
    if (!linkResult) {
      return;
    }
    const text = `${linkResult.command} ${linkResult.code}`;
    try {
      await navigator.clipboard.writeText(text);
      toast.success({ title: t("copied") });
    } catch {
      toast.error({ title: t("copy_failed") });
    }
  };

  const renderContent = () => {
    if (linkResult) {
      return (
        <VStack gap={3} align="stretch">
          <Text fontSize="sm">
            {linkResult.command === "/link"
              ? t("chat_instructions")
              : t("account_instructions")}
          </Text>
          <HStack borderWidth="1px" borderRadius="md" p={3}>
            <Text
              as="pre"
              flex={1}
              fontSize="xs"
              whiteSpace="pre-wrap"
              wordBreak="break-all"
            >
              {`${linkResult.command} ${linkResult.code}`}
            </Text>
            <IconAction label={t("copy")} onClick={copyCommand}>
              <LuCopy />
            </IconAction>
          </HStack>
          <Button
            w="full"
            variant="outline"
            onClick={() => setLinkResult(null)}
          >
            {t("close")}
          </Button>
        </VStack>
      );
    }

    return (
      <VStack gap={2} align="stretch">
        <Button
          w="full"
          variant="gradient"
          loading={busy === ActionType.REUSE_EVENT}
          disabled={busy !== null}
          onClick={onReuseEvent}
        >
          {t("reuse_event")}
        </Button>
        <Button
          w="full"
          variant="gradient"
          loading={busy === ActionType.TELEGRAM_CHAT}
          disabled={busy !== null}
          onClick={onTelegramChatLink}
        >
          {t("link_chat")}
        </Button>
        <Button
          w="full"
          variant="gradient"
          loading={busy === ActionType.TELEGRAM_ACCOUNT}
          disabled={busy !== null}
          onClick={onTelegramAccountLink}
        >
          {t("link_account")}
        </Button>
      </VStack>
    );
  };

  return (
    <SuperAdminGate user={user}>
      <Card.Root w="full">
        <Card.Header mb={2}>{t("title")}</Card.Header>
        <Card.Body>{renderContent()}</Card.Body>
      </Card.Root>
    </SuperAdminGate>
  );
}
