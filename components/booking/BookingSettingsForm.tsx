"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Box, HStack, Switch, VStack } from "@chakra-ui/react";
import { ApiError } from "@budu/api-client";
import type { BookingSettings, WebResource } from "@budu/api-client/web";
import { Button, Card, Heading, Input, Text, toast } from "@/ui/index";
import PageBar from "@/components/PageBar";
import WeekHours from "@/components/booking/WeekHours";
import { EVERY_DAY, LabeledField } from "@/components/fields";
import type { Locale } from "@/i18n/routing";
import { api } from "@/lib/api";
import { rowsToWeek, weekToRows } from "@/lib/bookingWeek";
import { formatDuration, parseDuration } from "@/lib/duration";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";

type Props = { placeId: string; settings: BookingSettings };

const MAX_CUTOFF_MINUTES = 30 * 24 * 60;

const inRange = (raw: string, min: number, max: number) =>
  /^\d{1,3}$/.test(raw.trim()) && Number(raw) >= min && Number(raw) <= max;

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
    week: rowsToWeek(hours),
    daysAhead: String(settings.booking_days_ahead),
    maxPerPlayer: String(settings.max_bookings_per_user),
    cutoff: formatDuration(settings.booking_cancel_cutoff_minutes, locale),
  };
}

type Draft = ReturnType<typeof toDraft>;

const isDaysAheadValid = (d: Draft) => inRange(d.daysAhead, 0, 365);
const isMaxValid = (d: Draft) => inRange(d.maxPerPlayer, 1, 100);

/** Minutes, or null when it can't be used. */
function parseCutoff(d: Draft): number | null {
  const minutes = parseDuration(d.cutoff);
  return minutes !== null && minutes <= MAX_CUTOFF_MINUTES ? minutes : null;
}

function HoursAndLimits({
  draft,
  onChange: set,
}: {
  draft: Draft;
  onChange: (change: Partial<Draft>) => void;
}) {
  const t = useTranslations("booking_admin");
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
        <WeekHours week={draft.week} onChange={(week) => set({ week })} />

        <Heading size="sm" as="h2">
          {t("limits")}
        </Heading>
        <LabeledField
          label={t("days_ahead")}
          hint={t("days_ahead_hint")}
          invalid={!isDaysAheadValid(draft)}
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
          invalid={!isMaxValid(draft)}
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
          invalid={parseCutoff(draft) === null}
        >
          <Input
            maxW="120px"
            value={draft.cutoff}
            onChange={(e) => set({ cutoff: e.target.value })}
          />
        </LabeledField>
      </VStack>
    </Card.Root>
  );
}

export default function BookingSettingsForm({
  placeId,
  placeName,
  settings,
}: Props & { placeName: string }) {
  const t = useTranslations("booking_admin");
  const ta = useTranslations("admin");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [draft, setDraft] = useState(() => toDraft(settings, locale));
  const [saved, setSaved] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedChanges(JSON.stringify(draft) !== JSON.stringify(saved));

  const set = (change: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...change }));

  const submit = () => {
    const cutoff = parseCutoff(draft);
    const problem = !isDaysAheadValid(draft)
      ? `${t("days_ahead")}: ${t("days_ahead_hint")}`
      : !isMaxValid(draft)
        ? `${t("max_per_player")}: ${t("max_per_player_hint")}`
        : cutoff === null
          ? `${t("cutoff")}: ${t("cutoff_hint")}`
          : null;
    setError(problem);
    if (problem || cutoff === null) {
      return;
    }
    startTransition(async () => {
      try {
        await api.bookingAdmin.updateSettings(placeId, {
          booking_hours: weekToRows(draft.week),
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

  const { resources, booking_hours: hours } = settings;
  const missing = !resources.some((r) => r.active)
    ? t("needs_tables")
    : hours.length === 0
      ? t("needs_hours")
      : null;

  return (
    <Box w="full">
      <PageBar
        crumbs={[
          { label: ta("title"), href: "/admin" },
          { label: placeName, href: `/admin/places/${placeId}/calendar` },
        ]}
        title={t("settings_link")}
      >
        <Button
          size="sm"
          variant="success"
          onClick={submit}
          loading={pending}
          disabled={pending}
        >
          {t("save")}
        </Button>
        {error && (
          <Text role="alert" fontSize="sm" color="red.500">
            {error}
          </Text>
        )}
      </PageBar>
      <VStack align="stretch" gap={4} p={4}>
        <Text muted fontSize="xs">
          {settings.timezone}
        </Text>
        <OnlineSwitch placeId={placeId} settings={settings} />
        {missing && (
          <Text role="status" fontSize="sm" color="orange.500">
            {missing}
          </Text>
        )}
        <Tables placeId={placeId} resources={resources} />
        <HoursAndLimits draft={draft} onChange={set} />
      </VStack>
    </Box>
  );
}
