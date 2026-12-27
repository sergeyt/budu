"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { ClientOnly, HStack, VStack } from "@chakra-ui/react";
import { api } from "@/lib/api";
import PageBar from "@/components/PageBar";
import { Button, Heading, Text, toast } from "@/ui/index";

const LANGUAGES = [
  { value: "ru", label: "Русский" },
  { value: "en", label: "English" },
] as const;

const THEMES = ["system", "light", "dark"] as const;

export default function SettingsForm() {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const router = useRouter();
  const locale = useLocale();
  const { theme, setTheme } = useTheme();
  const [pending, startTransition] = useTransition();

  const setLanguage = (value: (typeof LANGUAGES)[number]["value"]) =>
    startTransition(async () => {
      try {
        await api.me.updatePreferences({ locale: value });
        router.refresh();
      } catch {
        toast.error({ title: t("save_failed") });
      }
    });

  return (
    <VStack
      as="main"
      id="main"
      align="stretch"
      alignSelf="start"
      gap={6}
      w="full"
    >
      <PageBar crumbs={[{ label: tc("home"), href: "/" }]} title={t("title")} />

      <VStack
        align="stretch"
        gap={2}
        px={4}
        role="group"
        aria-label={t("language")}
      >
        <Heading size="sm">{t("language")}</Heading>
        <HStack>
          {LANGUAGES.map(({ value, label }) => (
            <Button
              key={value}
              lang={value}
              size="sm"
              variant={locale === value ? "solid" : "outline"}
              aria-pressed={locale === value}
              disabled={pending}
              onClick={() => setLanguage(value)}
            >
              {label}
            </Button>
          ))}
        </HStack>
        <Text fontSize="xs" muted>
          {t("language_hint")}
        </Text>
      </VStack>

      <VStack
        align="stretch"
        gap={2}
        px={4}
        role="group"
        aria-label={t("theme")}
      >
        <Heading size="sm">{t("theme")}</Heading>
        <HStack wrap="wrap" minH={9}>
          {/* The saved theme is known only in the browser. */}
          <ClientOnly>
            {THEMES.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={theme === value ? "solid" : "outline"}
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
              >
                {t(`theme_${value}`)}
              </Button>
            ))}
          </ClientOnly>
        </HStack>
      </VStack>
    </VStack>
  );
}
