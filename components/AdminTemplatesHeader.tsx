"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Box, HStack, VStack } from "@chakra-ui/react";
import { LuArrowLeft } from "react-icons/lu";
import IconAction from "@/components/IconAction";
import { Heading, Text } from "@/ui/index";

export default function AdminTemplatesHeader({
  placeName,
  timezone,
  templateCount,
  children,
}: {
  placeName: string;
  timezone: string;
  templateCount: number;
  children: ReactNode;
}) {
  const t = useTranslations("admin");
  return (
    <Box w="full" p={4}>
      <VStack align="stretch" gap={4}>
        <HStack justify="space-between" align="center">
          <VStack align="start" gap={0}>
            <Heading size="lg" as="h1">
              {placeName}
            </Heading>
            <Text muted fontSize="xs">
              {timezone} · {t("template_count", { count: templateCount })}
            </Text>
          </VStack>
          <IconAction label={t("back")} href="/admin">
            <LuArrowLeft />
          </IconAction>
        </HStack>
        {children}
      </VStack>
    </Box>
  );
}
