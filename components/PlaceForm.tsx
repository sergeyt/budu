"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Combobox,
  Field,
  Portal,
  useListCollection,
  VStack,
} from "@chakra-ui/react";
import { ApiError } from "@budu/api-client";
import PageBar from "@/components/PageBar";
import { api } from "@/lib/api";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { Button, Input, Textarea, toast } from "@/ui/index";

type Props = {
  /** Omit to create a new place. */
  place?: {
    id: string;
    name: string;
    timezone: string;
    location: string | null;
    description: string | null;
  };
  timezones: string[];
  timezoneLocked?: boolean;
};

// Lets "new york" find "America/New_York".
function searchable(text: string) {
  return text.toLowerCase().replaceAll("_", " ");
}

export function PlaceForm({ place, timezones, timezoneLocked }: Props) {
  const t = useTranslations("place_form");
  const ta = useTranslations("admin");
  const router = useRouter();
  const [name, setName] = useState(place?.name ?? "");
  const [timezone, setTimezone] = useState(place?.timezone ?? "");
  const [location, setLocation] = useState(place?.location ?? "");
  const [description, setDescription] = useState(place?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [timezoneText, setTimezoneText] = useState(timezone);
  const timezoneInput = useRef<HTMLInputElement>(null);
  const { collection, filter } = useListCollection({
    initialItems: timezones,
    filter: (zone, query) =>
      searchable(zone).includes(searchable(query.trim())),
  });

  // `required` only sees the typed text, which may not be a picked zone.
  const timezoneError = timezoneText === timezone ? "" : t("timezone_choose");
  useEffect(() => {
    timezoneInput.current?.setCustomValidity(timezoneError);
  }, [timezoneError]);

  useUnsavedChanges(
    name !== (place?.name ?? "") ||
      timezone !== (place?.timezone ?? "") ||
      location !== (place?.location ?? "") ||
      description !== (place?.description ?? ""),
  );

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const body = {
      name,
      timezone,
      location: location.trim() || null,
      description: description.trim() || null,
    };
    try {
      if (place) {
        await api.places.update(place.id, body);
      } else {
        await api.places.create(body);
      }
      toast.success({ title: t("saved") });
      router.push("/admin");
      router.refresh();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      toast.error({
        title:
          code === "PLACE_NAME_TAKEN"
            ? t("name_taken")
            : code === "TIMEZONE_LOCKED"
              ? t("timezone_locked")
              : t("save_failed"),
      });
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save}>
      <PageBar
        crumbs={[
          { label: ta("title"), href: "/admin" },
          ...(place
            ? [
                {
                  label: place.name,
                  href: `/admin/places/${place.id}/calendar`,
                },
              ]
            : []),
        ]}
        title={place ? t("edit") : t("add")}
      >
        <Button type="submit" size="sm" variant="success" loading={saving}>
          {t("save")}
        </Button>
      </PageBar>
      <VStack align="stretch" gap={4} p={4} maxW="lg" mx="auto">
        <Field.Root required>
          <Field.Label>{t("name")}</Field.Label>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field.Root>
        <Field.Root required disabled={timezoneLocked}>
          <Field.Label>{t("timezone")}</Field.Label>
          <Combobox.Root
            collection={collection}
            value={timezone ? [timezone] : []}
            onValueChange={(e) => setTimezone(e.value[0] ?? "")}
            onInputValueChange={(e) => {
              setTimezoneText(e.inputValue);
              if (e.reason === "input-change") {
                filter(e.inputValue);
              }
            }}
            onOpenChange={(e) => {
              // Typing can open the list: keep the search then.
              if (e.open && e.reason !== "input-change") {
                filter("");
              }
            }}
            openOnClick
          >
            <Combobox.Control>
              <Combobox.Input
                ref={timezoneInput}
                placeholder={t("timezone_choose")}
                onFocus={(e) => e.target.select()}
              />
              <Combobox.IndicatorGroup>
                <Combobox.Trigger />
              </Combobox.IndicatorGroup>
            </Combobox.Control>
            <Portal>
              <Combobox.Positioner>
                <Combobox.Content>
                  <Combobox.Empty>{t("timezone_not_found")}</Combobox.Empty>
                  {collection.items.map((zone) => (
                    <Combobox.Item item={zone} key={zone}>
                      {zone}
                      <Combobox.ItemIndicator />
                    </Combobox.Item>
                  ))}
                </Combobox.Content>
              </Combobox.Positioner>
            </Portal>
          </Combobox.Root>
          <Field.HelperText>
            {timezoneLocked ? t("timezone_locked") : t("timezone_hint")}
          </Field.HelperText>
        </Field.Root>
        <Field.Root>
          <Field.Label>{t("location")}</Field.Label>
          <Input
            type="url"
            pattern="https?://.+"
            title={t("location_hint")}
            placeholder="https://maps.app.goo.gl/…"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </Field.Root>
        <Field.Root>
          <Field.Label>{t("description")}</Field.Label>
          <Textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field.Root>
      </VStack>
    </form>
  );
}
