"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { HStack, Switch, VStack } from "@chakra-ui/react";
import { ApiError } from "@budu/api-client";
import type { BookingSettings, WebResource } from "@budu/api-client/web";
import { Button, Card, Heading, Input, Text, toast } from "@/ui/index";
import { DaysField, EVERY_DAY, LabeledField } from "@/components/fields";
import type { Locale } from "@/i18n/routing";
import { api } from "@/lib/api";
import { formatDuration, parseDuration } from "@/lib/duration";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";

type Props = { placeId: string; settings: BookingSettings };

const SLOT_MINUTES = [30, 60, 90, 120];
const MAX_CUTOFF_MINUTES = 30 * 24 * 60;

const inRange = (raw: string, min: number, max: number) =>
  /^\d{1,3}$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max;

export default function BookingSettingsForm({ placeId, settings }: Props) {
  const t = useTranslations("booking_admin");
  const { resources, booking_hours: hours } = settings;
  const missing = !resources.some((r) => r.active)
    ? t("needs_tables")
    : hours.length === 0
      ? t("needs_hours")
      : null;

  return (
    <VStack align="stretch" gap={4}>
      <OnlineSwitch placeId={placeId} settings={settings} />
      {missing && (
        <Text role="status" fontSize="sm" color="orange.500">
          {missing}
        </Text>
      )}
      <Tables placeId={placeId} resources={resources} />
      <HoursAndLimits placeId={placeId} settings={settings} />
    </VStack>
  );
}

function OnlineSwitch({ placeId, settings }: Props) {
  const t = useTranslations("booking_admin");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const toggle = (next: boolean) =>
    startTransition(async () => {
      try {
        await api.bookingAdmin.updateSettings(placeId, {
          booking_enabled: next,
        });
        router.refresh();
      } catch {
        toast.error({ title: t("save_failed") });
      }
    });

  return (
    <Card.Root p={3}>
      <Switch.Root
        checked={settings.booking_enabled}
        disabled={pending}
        onCheckedChange={(d) => toggle(d.checked)}
      >
        <Switch.HiddenInput />
        <Switch.Control />
        <Switch.Label>{t("online")}</Switch.Label>
      </Switch.Root>
      <Text fontSize="xs" muted mt={1}>
        {t("online_hint")}
      </Text>
    </Card.Root>
  );
}

function Tables({
  placeId,
  resources,
}: {
  placeId: string;
  resources: WebResource[];
}) {
  const t = useTranslations("booking_admin");
  const router = useRouter();
  const [count, setCount] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();

  const add = (names: string[]) =>
    startTransition(async () => {
      try {
        await api.bookingAdmin.addResources(placeId, names);
        router.refresh();
      } catch {
        toast.error({ title: t("save_failed") });
      }
    });

  const create = () => {
    const valid = inRange(count, 1, 50);
    setError(!valid);
    if (valid) {
      add(
        Array.from({ length: Number(count) }, (_, i) =>
          t("table_name", { number: i + 1 }),
        ),
      );
    }
  };

  const addOne = () => {
    const taken = new Set(resources.map((r) => r.name));
    let number = resources.length + 1;
    while (taken.has(t("table_name", { number }))) {
      number += 1;
    }
    add([t("table_name", { number })]);
  };

  return (
    <Card.Root p={3}>
      <VStack align="stretch" gap={3}>
        <Heading size="sm" as="h2">
          {t("tables")}
        </Heading>
        {resources.length === 0 ? (
          <>
            <LabeledField
              label={t("how_many")}
              hint={error ? t("how_many_invalid") : undefined}
              invalid={error}
            >
              <Input
                inputMode="numeric"
                maxW="120px"
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </LabeledField>
            <Button
              alignSelf="start"
              onClick={create}
              loading={pending}
              disabled={pending}
            >
              {t("create_tables")}
            </Button>
          </>
        ) : (
          <>
            <Text fontSize="xs" muted>
              {t("tables_hint")}
            </Text>
            {resources.map((r) => (
              <TableRow key={r.id} resource={r} />
            ))}
            <Button
              alignSelf="start"
              variant="outline"
              onClick={addOne}
              loading={pending}
              disabled={pending}
            >
              {t("add_table")}
            </Button>
          </>
        )}
      </VStack>
    </Card.Root>
  );
}

function TableRow({ resource }: { resource: WebResource }) {
  const t = useTranslations("booking_admin");
  const router = useRouter();
  const [name, setName] = useState(resource.name);
  const [pending, startTransition] = useTransition();
  const renamed = name.trim() !== resource.name;
  useUnsavedChanges(renamed);

  const update = (change: { name: string } | { active: boolean }) =>
    startTransition(async () => {
      try {
        const saved = await api.bookingAdmin.updateResource(
          resource.id,
          change,
        );
        if ("name" in change) {
          setName(saved.name);
        }
        router.refresh();
      } catch (e) {
        toast.error({
          title:
            e instanceof ApiError && e.code === "RESOURCE_NAME_TAKEN"
              ? t("name_taken")
              : t("save_failed"),
        });
      }
    });

  return (
    <HStack gap={2} opacity={resource.active ? 1 : 0.6}>
      <Input
        size="sm"
        maxW="240px"
        maxLength={60}
        aria-label={`${t("name")}: ${resource.name}`}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      {renamed && (
        <Button
          size="sm"
          disabled={pending || !name.trim()}
          onClick={() => update({ name: name.trim() })}
        >
          {t("rename")}
        </Button>
      )}
      <Switch.Root
        ml="auto"
        checked={resource.active}
        disabled={pending}
        onCheckedChange={(d) => update({ active: d.checked })}
      >
        <Switch.HiddenInput aria-label={t("active", { name: resource.name })} />
        <Switch.Control />
      </Switch.Root>
    </HStack>
  );
}

function toDraft(settings: BookingSettings, locale: Locale) {
  const hours =
    settings.booking_hours.length > 0
      ? settings.booking_hours
      : [
          {
            days_of_week: EVERY_DAY,
            opens_at: "10:00",
            closes_at: "22:00",
            slot_minutes: 60,
          },
        ];
  return {
    // Rows need a stable key: any of them can be removed.
    hours: hours.map((h, key) => ({ ...h, key })),
    daysAhead: String(settings.booking_days_ahead),
    maxPerPlayer: String(settings.max_bookings_per_user),
    cutoff: formatDuration(settings.booking_cancel_cutoff_minutes, locale),
  };
}

type Draft = ReturnType<typeof toDraft>;

function HoursAndLimits({ placeId, settings }: Props) {
  const t = useTranslations("booking_admin");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [draft, setDraft] = useState(() => toDraft(settings, locale));
  const [saved, setSaved] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedChanges(JSON.stringify(draft) !== JSON.stringify(saved));

  const set = (change: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...change }));
  const setRow = (key: number, change: Partial<Draft["hours"][number]>) =>
    set({
      hours: draft.hours.map((h) => (h.key === key ? { ...h, ...change } : h)),
    });

  const cutoff = parseDuration(draft.cutoff);
  const daysAheadValid = inRange(draft.daysAhead, 0, 365);
  const maxValid = inRange(draft.maxPerPlayer, 1, 100);
  const cutoffValid = cutoff !== null && cutoff <= MAX_CUTOFF_MINUTES;

  const submit = () => {
    const problem = draft.hours.some(
      (h) => h.days_of_week.length === 0 || !h.opens_at || !h.closes_at,
    )
      ? t("hours_invalid")
      : !daysAheadValid
        ? `${t("days_ahead")}: ${t("days_ahead_hint")}`
        : !maxValid
          ? `${t("max_per_player")}: ${t("max_per_player_hint")}`
          : !cutoffValid
            ? `${t("cutoff")}: ${t("cutoff_hint")}`
            : null;
    setError(problem);
    if (problem || cutoff === null) {
      return;
    }
    startTransition(async () => {
      try {
        await api.bookingAdmin.updateSettings(placeId, {
          booking_hours: draft.hours.map(({ key: _, ...hours }) => hours),
          booking_days_ahead: Number(draft.daysAhead),
          max_bookings_per_user: Number(draft.maxPerPlayer),
          booking_cancel_cutoff_minutes: cutoff,
        });
        setSaved(draft);
        toast.success({ title: t("saved") });
        router.refresh();
      } catch (e) {
        setError(
          e instanceof ApiError && e.code === "BOOKING_HOURS_OVERLAP"
            ? t("hours_overlap")
            : t("save_failed"),
        );
      }
    });
  };

  return (
    <Card.Root p={3}>
      <VStack align="stretch" gap={4}>
        <VStack align="start" gap={0}>
          <Heading size="sm" as="h2">
            {t("hours")}
          </Heading>
          <Text fontSize="xs" muted>
            {t("hours_hint")}
          </Text>
        </VStack>
        {draft.hours.map((h) => (
          <VStack
            key={h.key}
            align="stretch"
            gap={3}
            borderWidth="1px"
            rounded="md"
            p={3}
          >
            <DaysField
              value={h.days_of_week}
              onChange={(days) => setRow(h.key, { days_of_week: days })}
            />
            <HStack gap={3} align="start" maxW="360px">
              <LabeledField label={t("opens")}>
                <Input
                  type="time"
                  value={h.opens_at}
                  onChange={(e) => setRow(h.key, { opens_at: e.target.value })}
                />
              </LabeledField>
              <LabeledField label={t("closes")}>
                <Input
                  type="time"
                  value={h.closes_at}
                  onChange={(e) => setRow(h.key, { closes_at: e.target.value })}
                />
              </LabeledField>
            </HStack>
            <VStack align="stretch" gap={1} role="group" aria-label={t("slot")}>
              <Text fontSize="xs" muted>
                {t("slot")}
              </Text>
              <HStack gap={1} wrap="wrap">
                {SLOT_MINUTES.map((minutes) => (
                  <Button
                    key={minutes}
                    size="sm"
                    variant={h.slot_minutes === minutes ? "solid" : "outline"}
                    aria-pressed={h.slot_minutes === minutes}
                    onClick={() => setRow(h.key, { slot_minutes: minutes })}
                  >
                    {t("minutes", { count: minutes })}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  colorPalette="red"
                  ml="auto"
                  onClick={() =>
                    set({ hours: draft.hours.filter((o) => o.key !== h.key) })
                  }
                >
                  {t("remove_hours")}
                </Button>
              </HStack>
            </VStack>
          </VStack>
        ))}
        <Button
          alignSelf="start"
          variant="outline"
          onClick={() =>
            set({
              hours: [
                ...draft.hours,
                {
                  days_of_week: [],
                  opens_at: "10:00",
                  closes_at: "22:00",
                  slot_minutes: 60,
                  key: Math.max(-1, ...draft.hours.map((h) => h.key)) + 1,
                },
              ],
            })
          }
        >
          {t("add_hours")}
        </Button>

        <Heading size="sm" as="h2">
          {t("limits")}
        </Heading>
        <LabeledField
          label={t("days_ahead")}
          hint={t("days_ahead_hint")}
          invalid={!daysAheadValid}
        >
          <Input
            inputMode="numeric"
            maxW="120px"
            value={draft.daysAhead}
            onChange={(e) => set({ daysAhead: e.target.value })}
          />
        </LabeledField>
        <LabeledField
          label={t("max_per_player")}
          hint={t("max_per_player_hint")}
          invalid={!maxValid}
        >
          <Input
            inputMode="numeric"
            maxW="120px"
            value={draft.maxPerPlayer}
            onChange={(e) => set({ maxPerPlayer: e.target.value })}
          />
        </LabeledField>
        <LabeledField
          label={t("cutoff")}
          hint={t("cutoff_hint")}
          invalid={!cutoffValid}
        >
          <Input
            maxW="120px"
            value={draft.cutoff}
            onChange={(e) => set({ cutoff: e.target.value })}
          />
        </LabeledField>

        {error && (
          <Text role="alert" fontSize="sm" color="red.500">
            {error}
          </Text>
        )}
        <Button
          alignSelf="start"
          onClick={submit}
          loading={pending}
          disabled={pending}
        >
          {t("save")}
        </Button>
      </VStack>
    </Card.Root>
  );
}
