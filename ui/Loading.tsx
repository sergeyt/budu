"use client";

import { Center, type CenterProps, Spinner } from "@chakra-ui/react";
import { useTranslations } from "next-intl";

/** Spinner shown while data is being fetched. */
export function Loading(props: CenterProps) {
  const t = useTranslations("common");
  return (
    <Center
      role="status"
      aria-label={t("loading")}
      data-testid="loading"
      p={6}
      {...props}
    >
      <Spinner />
    </Center>
  );
}
