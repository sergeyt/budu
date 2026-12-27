"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Avatar,
  Box,
  HStack,
  Separator,
  Stack,
  VStack,
} from "@chakra-ui/react";
import { Text } from "@/ui/index";
import { type Registration, RegistrationStatus } from "@/types/model";

export type ParticipantRow = {
  id?: string;
  user_id: string;
  status: "CONFIRMED" | "RESERVED" | RegistrationStatus;
  created_at?: string | Date | number;
  display_name?: string;
  user?: { name?: string | null; email?: string | null; image?: string | null };
};

function sortByCreatedAt(a: ParticipantRow, b: ParticipantRow) {
  const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
  const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
  return ta - tb;
}

export default function ParticipantLists({
  participants,
  highlightUserId,
  maxH = "40dvh",
}: {
  participants: ParticipantRow[] | Registration[];
  highlightUserId?: string;
  maxH?: string;
}) {
  const t = useTranslations("participants");
  const locale = useLocale();
  const nameOf = (p: ParticipantRow) =>
    p.display_name ?? p.user?.name ?? t("anonymous");
  const { confirmed, reserved } = useMemo(() => {
    const list = [...participants] as ParticipantRow[];
    const confirmed = list
      .filter((p) => p.status === RegistrationStatus.CONFIRMED)
      .sort(sortByCreatedAt);
    const reserved = list
      .filter((p) => p.status === RegistrationStatus.RESERVED)
      .sort(sortByCreatedAt);
    return { confirmed, reserved };
  }, [participants]);

  const renderList = (rows: ParticipantRow[], label: string) => (
    <Stack gap={2}>
      <Text fontSize="sm">
        {label} ({rows.length})
      </Text>
      <VStack align="stretch" gap={2} maxH={maxH} overflowY="auto" mb={2}>
        {rows.length === 0 ? (
          <Text fontSize="xs" muted>
            —
          </Text>
        ) : (
          rows.map((it, i) => {
            const isYou = highlightUserId && it.user_id === highlightUserId;
            return (
              <HStack
                key={it.id ?? `${it.user_id}-${i}`}
                borderWidth="1px"
                rounded="xl"
                p={3}
                bg={isYou ? "bg.muted" : undefined}
              >
                <Avatar.Root size="sm">
                  <Avatar.Fallback name={nameOf(it)} />
                  <Avatar.Image src={it.user?.image ?? undefined} />
                </Avatar.Root>
                <Box flex="1">
                  <Text fontSize="sm" fontWeight="medium">
                    {nameOf(it)}
                    {isYou ? ` (${t("you")})` : ""}
                  </Text>
                </Box>
                {it.created_at && (
                  <Text fontSize="xs" muted>
                    {new Date(it.created_at).toLocaleTimeString(locale)}
                  </Text>
                )}
              </HStack>
            );
          })
        )}
      </VStack>
    </Stack>
  );

  return (
    <VStack align="stretch" gap={3}>
      {renderList(confirmed, t("confirmed_label"))}
      <Separator />
      {renderList(reserved, t("reserved_label"))}
    </VStack>
  );
}
