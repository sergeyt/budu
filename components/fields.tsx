"use client";

import { useLocale, useTranslations } from "next-intl";
import { Field, HStack, VStack } from "@chakra-ui/react";
import { Button, Text } from "@/ui/index";
import { weekdayLabels } from "@/lib/templates";

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export function DaysField({
  value,
  onChange,
}: {
  value: number[];
  onChange: (days: number[]) => void;
}) {
  const t = useTranslations("templates");
  const labels = weekdayLabels(useLocale());
  const everyDay = value.length === EVERY_DAY.length;

  const toggle = (day: number) =>
    onChange(
      value.includes(day)
        ? value.filter((d) => d !== day)
        : [...value, day].sort(),
    );

  return (
    <VStack align="stretch" gap={1} role="group" aria-label={t("days")}>
      <Text fontSize="xs" muted>
        {t("days")}
      </Text>
      <HStack gap={1} wrap="wrap">
        {EVERY_DAY.map((day) => (
          <Button
            key={day}
            name="days_of_week"
            size="sm"
            variant={value.includes(day) ? "solid" : "outline"}
            aria-pressed={value.includes(day)}
            onClick={() => toggle(day)}
          >
            {labels[day - 1]}
          </Button>
        ))}
        <Button
          size="sm"
          variant={everyDay ? "solid" : "outline"}
          aria-pressed={everyDay}
          onClick={() => onChange(everyDay ? [] : EVERY_DAY)}
        >
          {t("every_day")}
        </Button>
      </HStack>
    </VStack>
  );
}

export function LabeledField({
  label,
  hint,
  invalid,
  children,
}: {
  label: string;
  hint?: string;
  invalid?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Field.Root gap={1} invalid={invalid}>
      <Field.Label fontSize="xs" color="text.muted">
        {label}
      </Field.Label>
      {children}
      {hint &&
        (invalid ? (
          <Field.ErrorText>{hint}</Field.ErrorText>
        ) : (
          <Field.HelperText>{hint}</Field.HelperText>
        ))}
    </Field.Root>
  );
}
