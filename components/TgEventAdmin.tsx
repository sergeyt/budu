"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Field, HStack, VStack } from "@chakra-ui/react";
import { BannerField, type BannerChoice } from "@/components/BannerField";
import { errorKey, TgError } from "@/components/TgShell";
import type { TgEventState, UpdateTgEventBody } from "@/lib/api";
import { toDateTimeInput } from "@/lib/format";
import { countOrNull, isValidCount } from "@/lib/util";
import { Button, Input, Textarea } from "@/ui/index";

/** Edit and cancel, for admins of the event's place. */
export default function TgEventAdmin({
  event,
  banners,
  onSave,
  onCancelEvent,
}: {
  event: TgEventState["event"];
  banners: BannerChoice[];
  onSave: (changes: UpdateTgEventBody) => Promise<void>;
  onCancelEvent: (reason: string) => Promise<void>;
}) {
  const t = useTranslations("calendar");
  const tm = useTranslations("mini_app");
  const [mode, setMode] = useState<"edit" | "cancel" | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startAt, setStartAt] = useState("");
  const [capacity, setCapacity] = useState("");
  const [banner, setBanner] = useState<BannerChoice | null>(null);
  const [bannerUrl, setBannerUrl] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const savedStart = toDateTimeInput(event.start_at, event.place_timezone);

  const open = (next: "edit" | "cancel") => {
    setTitle(event.title);
    setDescription(event.description ?? "");
    setStartAt(savedStart);
    setCapacity(event.capacity?.toString() ?? "");
    setBanner(event.banner ?? null);
    setBannerUrl("");
    setReason("");
    setError(null);
    setMode(next);
  };

  const submit = (action: () => Promise<void>) =>
    startTransition(async () => {
      setError(null);
      try {
        await action();
        setMode(null);
      } catch (err) {
        setError(tm(errorKey(err, "change_failed")));
      }
    });

  const save = () => {
    if (!isValidCount(capacity)) {
      setError(t("number_invalid"));
      return;
    }
    const trimmedUrl = bannerUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith("https://")) {
      setError(t("banner_invalid"));
      return;
    }
    const next = {
      title: title.trim(),
      description: description.trim() || null,
      capacity: countOrNull(capacity),
    };
    // Only what was edited, so it can't undo another admin's change.
    const changes: UpdateTgEventBody = {
      ...(next.title !== event.title && { title: next.title }),
      ...(next.description !== event.description && {
        description: next.description,
      }),
      ...(startAt !== savedStart && { start_at: startAt }),
      ...(next.capacity !== event.capacity && { capacity: next.capacity }),
      ...(trimmedUrl ? { banner_url: trimmedUrl } : {}),
      ...(!trimmedUrl && (banner?.id ?? null) !== (event.banner?.id ?? null)
        ? { banner_id: banner?.id ?? null }
        : {}),
    };
    submit(() => onSave(changes));
  };

  if (!mode) {
    return (
      <HStack>
        <Button flex={1} variant="outline" onClick={() => open("edit")}>
          {t("edit")}
        </Button>
        <Button flex={1} variant="danger" onClick={() => open("cancel")}>
          {t("cancel_event")}
        </Button>
      </HStack>
    );
  }

  return (
    <VStack align="stretch" gap={3}>
      {mode === "edit" ? (
        <>
          <Field.Root>
            <Field.Label>{t("field_title")}</Field.Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field.Root>
          <Field.Root>
            <Field.Label>{t("description")}</Field.Label>
            <Textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field.Root>
          <BannerField
            banner={banner}
            banners={banners}
            url={bannerUrl}
            labels={{
              label: t("banner"),
              hint: t("banner_hint"),
              url: t("banner_url"),
              clear: t("banner_clear"),
              previous: t("banner_previous"),
              invalid: t("banner_invalid"),
            }}
            onChange={({ banner: next, url }) => {
              setBanner(next);
              setBannerUrl(url);
            }}
          />
          <Field.Root>
            <Field.Label>{t("start")}</Field.Label>
            <Input
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
            />
            <Field.HelperText>
              {t("start_hint", { timezone: event.place_timezone })}
            </Field.HelperText>
          </Field.Root>
          <Field.Root>
            <Field.Label>{t("capacity")}</Field.Label>
            <Input
              inputMode="numeric"
              placeholder="∞"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </Field.Root>
        </>
      ) : (
        <Field.Root>
          <Field.Label>{t("cancel_reason_title")}</Field.Label>
          <Textarea
            rows={3}
            placeholder={t("cancel_reason_placeholder")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field.Root>
      )}
      {error && <TgError>{error}</TgError>}
      <HStack>
        {mode === "edit" ? (
          <Button
            flex={1}
            loading={pending}
            disabled={!title.trim() || !startAt}
            onClick={save}
          >
            {t("save")}
          </Button>
        ) : (
          <Button
            flex={1}
            variant="danger"
            loading={pending}
            disabled={reason.trim().length < 3}
            onClick={() => submit(() => onCancelEvent(reason.trim()))}
          >
            {t("confirm_cancel")}
          </Button>
        )}
        <Button
          flex={1}
          variant="outline"
          disabled={pending}
          onClick={() => setMode(null)}
        >
          {tm("back")}
        </Button>
      </HStack>
    </VStack>
  );
}
