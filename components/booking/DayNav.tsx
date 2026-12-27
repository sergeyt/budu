"use client";

import { useTranslations } from "next-intl";
import { HStack } from "@chakra-ui/react";
import { DateTime } from "luxon";
import { Button, Input } from "@/ui/index";

/** Previous day, date field, next day. Dates are "YYYY-MM-DD". */
export default function DayNav({
  date,
  today,
  min,
  max,
  onChange,
}: {
  date: string;
  today: string;
  min?: string;
  max?: string;
  onChange: (date: string) => void;
}) {
  const t = useTranslations("booking");
  const shifted = (days: number) =>
    DateTime.fromISO(date).plus({ days }).toFormat("yyyy-MM-dd");
  const allowed = (day: string) => (!min || day >= min) && (!max || day <= max);

  return (
    <HStack gap={2} wrap="wrap">
      <Button
        variant="outline"
        aria-label={t("previous_day")}
        disabled={!allowed(shifted(-1))}
        onClick={() => onChange(shifted(-1))}
      >
        ←
      </Button>
      <Input
        type="date"
        w="auto"
        aria-label={t("day")}
        value={date}
        min={min}
        max={max}
        onChange={(e) => {
          const day = e.target.value;
          if (day && allowed(day)) {
            onChange(day);
          }
        }}
      />
      <Button
        variant="outline"
        aria-label={t("next_day")}
        disabled={!allowed(shifted(1))}
        onClick={() => onChange(shifted(1))}
      >
        →
      </Button>
      {date !== today && (
        <Button variant="ghost" onClick={() => onChange(today)}>
          {t("today")}
        </Button>
      )}
    </HStack>
  );
}
