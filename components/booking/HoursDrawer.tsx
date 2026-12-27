"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CloseButton, Drawer, HStack, VStack } from "@chakra-ui/react";
import { Button, Input, Text } from "@/ui/index";
import { DaysField, EVERY_DAY, LabeledField } from "@/components/fields";
import {
  type BlockHours,
  blockScopes,
  changeWeek,
  type WeekBlock,
  weekOverlaps,
} from "@/lib/bookingWeek";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { weekdayLabels } from "@/lib/templates";

const SLOT_MINUTES = [30, 60, 90, 120];

/** Add hours to the week, or change the tapped block on one or more days. */
export default function HoursDrawer({
  week,
  block,
  isNew,
  onChange,
  onClose,
}: {
  week: WeekBlock[];
  block: WeekBlock;
  isNew: boolean;
  onChange: (week: WeekBlock[]) => void;
  onClose: () => void;
}) {
  const t = useTranslations("booking_admin");
  const tDays = useTranslations("templates");
  const labels = weekdayLabels(useLocale());
  const scopes = isNew ? [] : blockScopes(week, block);
  const [draft, setDraft] = useState(() => {
    const { day, ...hours } = block;
    // The weekdays or the weekend, when there is such a choice.
    return { hours, days: scopes[1] ?? scopes[0] ?? [day] };
  });
  const [initial] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const confirmDiscard = useUnsavedChanges(
    JSON.stringify(draft) !== JSON.stringify(initial),
  );
  const { hours, days } = draft;

  const setHours = (change: Partial<BlockHours>) =>
    setDraft((d) => ({ ...d, hours: { ...d.hours, ...change } }));
  const setDays = (next: number[]) => setDraft((d) => ({ ...d, days: next }));

  const scopeLabel = (scope: number[]) => {
    const isRange =
      scope.length > 2 && scope.at(-1) === scope[0] + scope.length - 1;
    if (scope.length === EVERY_DAY.length) {
      return tDays("every_day");
    }
    return isRange
      ? `${labels[scope[0] - 1]}–${labels[scope[scope.length - 1] - 1]}`
      : scope.map((day) => labels[day - 1]).join(", ");
  };

  const apply = () => {
    if (days.length === 0 || !hours.opens_at || !hours.closes_at) {
      setError(t("hours_invalid"));
      return;
    }
    const next = changeWeek(week, days, isNew ? null : block, hours);
    if (weekOverlaps(next)) {
      setError(t("hours_overlap"));
      return;
    }
    onChange(next);
    onClose();
  };

  return (
    <Drawer.Root
      open
      onOpenChange={(e) => {
        if (!e.open && confirmDiscard()) {
          onClose();
        }
      }}
      placement="end"
      size="md"
    >
      <Drawer.Backdrop />
      <Drawer.Positioner>
        <Drawer.Content>
          <Drawer.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Drawer.CloseTrigger>
          <Drawer.Header>
            <Drawer.Title>{t("hours")}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            <VStack align="stretch" gap={4}>
              {isNew ? (
                <DaysField value={days} onChange={setDays} />
              ) : (
                <VStack
                  align="stretch"
                  gap={1}
                  role="group"
                  aria-label={t("apply_to")}
                >
                  <Text fontSize="xs" muted>
                    {t("apply_to")}
                  </Text>
                  <HStack gap={1} wrap="wrap">
                    {scopes.map((scope) => (
                      <Button
                        key={scope.length}
                        size="sm"
                        variant={
                          scope.length === days.length ? "solid" : "outline"
                        }
                        aria-pressed={scope.length === days.length}
                        onClick={() => setDays(scope)}
                      >
                        {scopeLabel(scope)}
                      </Button>
                    ))}
                  </HStack>
                </VStack>
              )}

              <HStack gap={3} align="start">
                <LabeledField label={t("opens")}>
                  <Input
                    type="time"
                    value={hours.opens_at}
                    onChange={(e) => setHours({ opens_at: e.target.value })}
                  />
                </LabeledField>
                <LabeledField label={t("closes")}>
                  <Input
                    type="time"
                    value={hours.closes_at}
                    onChange={(e) => setHours({ closes_at: e.target.value })}
                  />
                </LabeledField>
              </HStack>
              <Text fontSize="xs" muted>
                {t("closes_hint")}
              </Text>

              <VStack
                align="stretch"
                gap={1}
                role="group"
                aria-label={t("slot")}
              >
                <Text fontSize="xs" muted>
                  {t("slot")}
                </Text>
                <HStack gap={1} wrap="wrap">
                  {SLOT_MINUTES.map((minutes) => (
                    <Button
                      key={minutes}
                      size="sm"
                      variant={
                        hours.slot_minutes === minutes ? "solid" : "outline"
                      }
                      aria-pressed={hours.slot_minutes === minutes}
                      onClick={() => setHours({ slot_minutes: minutes })}
                    >
                      {t("minutes", { count: minutes })}
                    </Button>
                  ))}
                </HStack>
              </VStack>

              {error && (
                <Text role="alert" fontSize="sm" color="red.500">
                  {error}
                </Text>
              )}
              <Button onClick={apply}>{t("hours_done")}</Button>
              {!isNew && (
                <Button
                  variant="ghost"
                  colorPalette="red"
                  onClick={() => {
                    onChange(changeWeek(week, days, block, null));
                    onClose();
                  }}
                >
                  {t("remove_hours")}
                </Button>
              )}
            </VStack>
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
