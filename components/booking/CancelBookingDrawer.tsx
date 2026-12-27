"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  Checkbox,
  CloseButton,
  Drawer,
  HStack,
  VStack,
} from "@chakra-ui/react";
import type { StaffBooking } from "@budu/api-client/web";
import { Button, Text, Textarea, toast } from "@/ui/index";
import { LabeledField } from "@/components/fields";
import { api } from "@/lib/api";

/** Cancel a booking, telling the player why, or open closed tables again. */
export default function CancelBookingDrawer({
  placeId,
  booking,
  when,
  group,
  onClose,
  onCancelled,
}: {
  placeId: string;
  booking: StaffBooking;
  when: string;
  group: StaffBooking[];
  onClose: () => void;
  onCancelled: () => void;
}) {
  const t = useTranslations("booking_admin");
  const [reason, setReason] = useState("");
  const [wholeGroup, setWholeGroup] = useState(true);
  const [pending, startTransition] = useTransition();
  const isBlock = booking.type === "BLOCK";

  const submit = () =>
    startTransition(async () => {
      try {
        await api.bookingAdmin.cancel(placeId, {
          booking_ids:
            wholeGroup && group.length > 1
              ? group.map((b) => b.id)
              : [booking.id],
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
                  booking.resource_name,
                  when,
                  booking.player_name ?? booking.note,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              {group.length > 1 && (
                <Checkbox.Root
                  checked={wholeGroup}
                  onCheckedChange={(e) => setWholeGroup(e.checked === true)}
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control />
                  <Checkbox.Label>
                    {t("cancel_all", {
                      tables: group.map((b) => b.resource_name).join(", "),
                    })}
                  </Checkbox.Label>
                </Checkbox.Root>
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
                  disabled={pending}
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
