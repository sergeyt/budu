"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { HStack, VStack } from "@chakra-ui/react";
import { LuUnlink } from "react-icons/lu";
import IconAction from "@/components/IconAction";
import PageBar from "@/components/PageBar";
import { api } from "@/lib/api";
import { Card, Link, Text, toast } from "@/ui/index";

type Chat = { id: string; name: string | null; url: string | null };

export default function PlaceChats({
  placeId,
  placeName,
  chats,
  canUnlink,
}: {
  placeId: string;
  placeName: string;
  chats: Chat[];
  canUnlink: boolean;
}) {
  const t = useTranslations("place_chats");
  const ta = useTranslations("admin");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const unlink = (chatId: string, name: string) => {
    if (!confirm(t("confirm_unlink", { chat: name }))) {
      return;
    }
    startTransition(async () => {
      try {
        await api.places.unlinkChannel(placeId, chatId);
        toast.success({ title: t("unlinked") });
      } catch {
        toast.error({ title: t("unlink_failed") });
      }
      router.refresh();
    });
  };

  return (
    <>
      <PageBar
        crumbs={[
          { label: ta("title"), href: "/admin" },
          { label: placeName, href: `/admin/places/${placeId}/calendar` },
        ]}
        title={t("title")}
      />
      <VStack align="stretch" gap={2} p={4} maxW="lg" mx="auto">
        <Text muted fontSize="sm">
          {t("hint")}
        </Text>
        {chats.length === 0 && <Text>{t("empty")}</Text>}
        {chats.map((chat) => {
          const name = chat.name ?? t("unnamed");
          return (
            <Card.Root key={chat.id} p={3} data-testid="place-chat">
              <HStack justify="space-between" gap={2}>
                <VStack align="start" gap={0} minW={0}>
                  {chat.url ? (
                    <Link
                      href={chat.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {name}
                    </Link>
                  ) : (
                    <>
                      <Text>{name}</Text>
                      <Text muted fontSize="xs">
                        {t("private")}
                      </Text>
                    </>
                  )}
                </VStack>
                {canUnlink && (
                  <IconAction
                    label={t("unlink")}
                    colorPalette="red"
                    disabled={pending}
                    onClick={() => unlink(chat.id, name)}
                  >
                    <LuUnlink />
                  </IconAction>
                )}
              </HStack>
            </Card.Root>
          );
        })}
      </VStack>
    </>
  );
}
