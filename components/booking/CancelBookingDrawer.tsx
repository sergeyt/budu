"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Checkbox,
  CloseButton,
  Drawer,
  HStack,
  VStack,
} from "@chakra-ui/react";
import { DateTime } from "luxon";
import type { StaffBooking } from "@budu/api-client/web";
import { Button, Text, Textarea, toast } from "@/ui/index";
import { formatRange } from "@/components/booking/format";
import { LabeledField } from "@/components/fields";
import { api } from "@/lib/api";

/** A booking: cancel it, telling the player why, or open closed tables again. */
export default function CancelBookingDrawer({
  placeId,
  timezone,
  bookings,
  conflict,
  onClose,
  onCancelled,
}: {
  placeId: string;
  timezone: string;
  /** One booking, or the same thing put on several tables at once. */
  bookings: StaffBooking[];
  /** An event takes the tables at that time. */
  conflict: boolean;
  onClose: () => void;
  onCancelled: () => void;
}) {
  const t = useTranslations("booking_admin");
  const [reason, setReason] = useState("");
  const [chosen, setChosen] = useState(() => bookings.map((b) => b.id));
  const [pending, startTransition] = useTransition();
  const locale = useLocale();
  const [booking] = bookings;
  const isBlock = booking.type === "BLOCK";
  const day = DateTime.fromISO(booking.start_at, { zone: timezone });
  const when = `${day.toLocaleString(
    { weekday: "short", day: "numeric", month: "short" },
    { locale },
  )}, ${formatRange(booking, { timezone, locale, date: day.toFormat("yyyy-MM-dd") })}`;

  const submit = () =>
    startTransition(async () => {
      try {
        await api.bookingAdmin.cancel(placeId, {
          booking_ids: chosen,
          reason: reason.trim() || undefined,
        });
        toast.success({ title: t(isBlock ? "opened" : "cancelled") });
        onCancelled();
      } catch {
        toast.error({ title: t("cancel_failed") });
      }
    });

  return (
    <Drawer.Root
      open
      onOpenChange={(e) => {
        if (!e.open) {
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
              {t(isBlock ? "open_title" : "cancel_title")}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            <VStack align="stretch" gap={4}>
              <Text>
                {[
                  bookings.length === 1 && booking.resource_name,
                  when,
                  booking.player_name,
                  booking.note,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {conflict && (
                <Text role="alert" fontSize="sm" color="orange.500">
                  {t("event_conflict")}
                </Text>
              )}
              {bookings.length > 1 && (
                <VStack
                  align="start"
                  gap={2}
                  role="group"
                  aria-label={t("tables")}
                >
                  {bookings.map((b) => (
                    <Checkbox.Root
                      key={b.id}
                      checked={chosen.includes(b.id)}
                      onCheckedChange={(e) =>
                        setChosen((ids) =>
                          e.checked === true
                            ? [...ids, b.id]
                            : ids.filter((id) => id !== b.id),
                        )
                      }
                    >
                      <Checkbox.HiddenInput />
                      <Checkbox.Control />
                      <Checkbox.Label>{b.resource_name}</Checkbox.Label>
                    </Checkbox.Root>
                  ))}
                </VStack>
              )}
              {booking.type === "PLAYER" && (
                <LabeledField label={t("reason")}>
                  <Textarea
                    value={reason}
                    maxLength={2000}
                    rows={3}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </LabeledField>
              )}
              <HStack>
                <Button
                  variant={isBlock ? "solid" : "danger"}
                  onClick={submit}
                  loading={pending}
                  disabled={pending || chosen.length === 0}
                >
                  {t(isBlock ? "confirm_open" : "confirm_cancel")}
                </Button>
                <Button variant="outline" onClick={onClose} disabled={pending}>
                  {t("keep")}
                </Button>
              </HStack>
            </VStack>
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
