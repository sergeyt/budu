"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Box, CloseButton, Drawer, HStack, VStack } from "@chakra-ui/react";
import { ApiError } from "@budu/api-client";
import type {
  ReserveBody,
  StaffBooking,
  WebResource,
} from "@budu/api-client/web";
import { Button, Input, Text, toast } from "@/ui/index";
import { LabeledField } from "@/components/fields";
import { formatRange } from "@/components/booking/format";
import { api } from "@/lib/api";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";

export type ReserveDraft = Required<ReserveBody>;

const editTimes = process.env.NEXT_PUBLIC_BOOKING_ADMIN_EDIT_TIMES === "1";

/** Write down a booking for a person, or close tables for a while. */
export default function ReserveDrawer({
  placeId,
  timezone,
  date,
  resources,
  initial,
  onClose,
  onSaved,
}: {
  placeId: string;
  timezone: string;
  date: string;
  resources: WebResource[];
  initial: ReserveDraft;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("booking_admin");
  const locale = useLocale();
  const [draft, setDraft] = useState<ReserveDraft>({
    ...initial,
    start_at: initial.start_at || `${date}T12:00`,
    end_at: initial.end_at || `${date}T13:00`,
  });
  const [saved] = useState(draft);
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<StaffBooking[]>([]);
  const [pending, startTransition] = useTransition();
  const confirmDiscard = useUnsavedChanges(
    JSON.stringify(draft) !== JSON.stringify(saved),
  );

  const set = (change: Partial<ReserveDraft>) =>
    setDraft((d) => ({ ...d, ...change }));
  const all = resources.map((r) => r.id);
  const chosen = draft.resource_ids;
  const allChosen = chosen.length === all.length;
  const isBlock = draft.type === "BLOCK";
  const when = formatRange(
    { start_at: draft.start_at, end_at: draft.end_at },
    { timezone, locale, date: draft.start_at.slice(0, 10) || date },
  );

  const problem = () => {
    if (chosen.length === 0) {
      return t("tables_required");
    }
    if (!draft.start_at || !draft.end_at) {
      return t("times_required");
    }
    if (draft.end_at <= draft.start_at) {
      return t("range_invalid");
    }
    if (!draft.note.trim()) {
      return `${t(isBlock ? "note_block" : "note_staff")}: ${t("note_required")}`;
    }
    return null;
  };

  const submit = () => {
    const found = problem();
    setError(found);
    setConflicts([]);
    if (found) {
      return;
    }
    startTransition(async () => {
      try {
        await api.bookingAdmin.reserve(placeId, draft);
        toast.success({ title: t("reserved") });
        onSaved();
      } catch (e) {
        const code = e instanceof ApiError ? e.code : undefined;
        if (e instanceof ApiError && code === "BOOKING_CONFLICT") {
          setError(t("conflict"));
          setConflicts((e.details as { bookings: StaffBooking[] }).bookings);
        } else if (code === "EVENT_AT_THAT_TIME") {
          setError(t("event_at_that_time"));
        } else if (code === "INVALID_BOOKING_RANGE") {
          setError(t("range_invalid"));
        } else {
          setError(t("save_failed"));
        }
      }
    });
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
            <Drawer.Title>
              {t(isBlock ? "kind_block" : "kind_staff")}
            </Drawer.Title>
            {!editTimes && (
              <Text fontSize="sm" muted>
                {when}
              </Text>
            )}
          </Drawer.Header>
          <Drawer.Body>
            <VStack align="stretch" gap={4}>
              <HStack gap={1} role="group" aria-label={t("kind")} wrap="wrap">
                {(["STAFF", "BLOCK"] as const).map((type) => (
                  <Button
                    key={type}
                    size="sm"
                    variant={draft.type === type ? "solid" : "outline"}
                    aria-pressed={draft.type === type}
                    onClick={() => set({ type })}
                  >
                    {t(type === "STAFF" ? "kind_staff" : "kind_block")}
                  </Button>
                ))}
              </HStack>

              <VStack
                align="stretch"
                gap={1}
                role="group"
                aria-label={t("tables")}
              >
                <Text fontSize="xs" muted>
                  {t("tables")}
                </Text>
                <HStack gap={1} wrap="wrap">
                  {resources.map((r) => (
                    <Button
                      key={r.id}
                      size="sm"
                      variant={chosen.includes(r.id) ? "solid" : "outline"}
                      aria-pressed={chosen.includes(r.id)}
                      onClick={() =>
                        set({
                          resource_ids: chosen.includes(r.id)
                            ? chosen.filter((id) => id !== r.id)
                            : [...chosen, r.id],
                        })
                      }
                    >
                      {r.name}
                    </Button>
                  ))}
                  {resources.length > 1 && (
                    <Button
                      size="sm"
                      variant={allChosen ? "solid" : "outline"}
                      aria-pressed={allChosen}
                      onClick={() =>
                        set({ resource_ids: allChosen ? [] : all })
                      }
                    >
                      {t("all_tables")}
                    </Button>
                  )}
                </HStack>
              </VStack>

              {editTimes && (
                <>
                  <LabeledField label={t("from")}>
                    <Input
                      type="datetime-local"
                      value={draft.start_at}
                      onChange={(e) => set({ start_at: e.target.value })}
                    />
                  </LabeledField>
                  <LabeledField
                    label={t("to")}
                    hint={t("times_hint", { timezone })}
                  >
                    <Input
                      type="datetime-local"
                      value={draft.end_at}
                      onChange={(e) => set({ end_at: e.target.value })}
                    />
                  </LabeledField>
                </>
              )}
              <LabeledField label={t(isBlock ? "note_block" : "note_staff")}>
                <Input
                  value={draft.note}
                  maxLength={200}
                  placeholder={t(
                    isBlock
                      ? "note_block_placeholder"
                      : "note_staff_placeholder",
                  )}
                  onChange={(e) => set({ note: e.target.value })}
                />
              </LabeledField>

              {error && (
                <Box role="alert" fontSize="sm" color="red.500">
                  {error}
                  {conflicts.map((b) => (
                    <Box key={b.id}>
                      {b.resource_name},{" "}
                      {formatRange(b, { timezone, locale, date })} ·{" "}
                      {b.player_name ?? b.note ?? t("player_unknown")}
                    </Box>
                  ))}
                </Box>
              )}
              <Button onClick={submit} loading={pending} disabled={pending}>
                {t("save")}
              </Button>
            </VStack>
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
