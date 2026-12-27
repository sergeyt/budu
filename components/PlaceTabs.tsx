"use client";

import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { HStack } from "@chakra-ui/react";
import type { PlaceTab } from "@/lib/placeTabs";
import { Button } from "@/ui/index";

/** The player's screens. A tab without a link isn't available to them. */
export default function PlaceTabs({
  hrefs,
  current,
}: {
  hrefs: Partial<Record<PlaceTab, string>>;
  current?: PlaceTab;
}) {
  const t = useTranslations("booking");
  const labels = {
    calendar: t("tab_calendar"),
    booking: t("tab_booking"),
    my: t("tab_my"),
  };
  return (
    <HStack as="nav" aria-label={t("tabs")} gap={1} wrap="wrap">
      {(["calendar", "booking", "my"] as const).map((tab) => {
        const href = hrefs[tab];
        return (
          href && (
            <Button
              key={tab}
              asChild
              size="sm"
              variant={tab === current ? "solid" : "ghost"}
            >
              <NextLink
                href={href}
                prefetch={false}
                aria-current={tab === current ? "page" : undefined}
              >
                {labels[tab]}
              </NextLink>
            </Button>
          )
        );
      })}
    </HStack>
  );
}
