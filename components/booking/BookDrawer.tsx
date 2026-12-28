"use client";

import { useState, useTransition } from "react";
import NextLink from "next/link";
import { useTranslations } from "next-intl";
import { CloseButton, Drawer, HStack, VStack } from "@chakra-ui/react";
import type { DaySlots, PlayerBooking } from "@budu/api-client/web";
import { Button, Input, Text } from "@/ui/index";
import { LabeledField } from "@/components/fields";
import type { BookingsApi } from "@/lib/api";

type Slot = DaySlots["slots"][number];

/** Confirm a table and optional note for one time slot. */
export default function BookDrawer({
  title,
  time,
  slot,
  resources,
  bookings,
  signInHref,
  onClose,
  onBooked,
  onFailed,
}: {
  title: string;
  time: string;
  slot: Slot;
  resources: DaySlots["resources"];
  bookings: BookingsApi | null;
  signInHref?: string;
  onClose: () => void;
  onBooked: (booking: PlayerBooking) => void;
  onFailed: (err: unknown) => void;
}) {
  const t = useTranslations("booking");
  const [resourceId, setResourceId] = useState(resources[0]?.id ?? "");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  const book = (client: BookingsApi) =>
    startTransition(async () => {
      try {
        onBooked(
          await client.book({
            resource_id: resourceId,
            start_at: slot.start_at,
            note: note.trim() || null,
          }),
        );
      } catch (err) {
        onFailed(err);
      }
    });

  return (
    <Drawer.Root
      open
      onOpenChange={(e) => {
        if (!e.open && !pending) {
          onClose();
        }
      }}
      placement="bottom"
    >
      <Drawer.Backdrop />
      <Drawer.Positioner>
        <Drawer.Content>
          <Drawer.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Drawer.CloseTrigger>
          <Drawer.Header>
            <Drawer.Title _firstLetter={{ textTransform: "uppercase" }}>
              {title}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body pb={6}>
            <Text mb={4}>{time}</Text>
            {bookings ? (
              <VStack align="stretch" gap={4} maxW="md">
                <VStack
                  align="stretch"
                  gap={1}
                  role="group"
                  aria-label={t("choose_table")}
                >
                  <Text fontSize="xs" muted>
                    {t("choose_table")}
                  </Text>
                  <HStack gap={1} wrap="wrap">
                    {resources.map((r) => (
                      <Button
                        key={r.id}
                        size="sm"
                        variant={r.id === resourceId ? "solid" : "outline"}
                        aria-pressed={r.id === resourceId}
                        onClick={() => setResourceId(r.id)}
                      >
                        {r.name}
                      </Button>
                    ))}
                  </HStack>
                </VStack>
                <LabeledField label={t("note")} hint={t("note_hint")}>
                  <Input
                    value={note}
                    maxLength={200}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </LabeledField>
                <Button
                  onClick={() => book(bookings)}
                  loading={pending}
                  disabled={pending || !resourceId}
                >
                  {t("book")}
                </Button>
              </VStack>
            ) : (
              <Button asChild>
                <NextLink href={signInHref ?? "/"}>{t("sign_in")}</NextLink>
              </Button>
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
