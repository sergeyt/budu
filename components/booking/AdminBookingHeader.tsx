"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Box, HStack, VStack } from "@chakra-ui/react";
import { Heading, Link, Text } from "@/ui/index";

export default function AdminBookingHeader({
  placeId,
  placeName,
  timezone,
  screen,
  children,
}: {
  placeId: string;
  placeName: string;
  timezone: string;
  screen: "day" | "settings";
  children: ReactNode;
}) {
  const t = useTranslations("booking_admin");
  const base = `/admin/places/${placeId}/booking`;
  return (
    <Box w="full" p={4}>
      <VStack align="stretch" gap={4}>
        <HStack justify="space-between" wrap="wrap" gap={2}>
          <VStack align="start" gap={0}>
            <Heading size="lg" as="h1">
              {placeName} — {t("title")}
            </Heading>
            <Text muted fontSize="xs">
              {timezone}
            </Text>
          </VStack>
          <HStack gap={3} fontSize="sm">
            {screen === "day" ? (
              <Link href={`${base}/settings`}>{t("settings_link")}</Link>
            ) : (
              <Link href={base}>{t("day_link")}</Link>
            )}
            <Link href="/admin">{t("back")}</Link>
          </HStack>
        </HStack>
        {children}
      </VStack>
    </Box>
  );
}
