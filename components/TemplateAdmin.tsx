"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Box, HStack, Switch, VStack } from "@chakra-ui/react";
import {
  api,
  type CreateEventTemplateBody,
  type TemplateChannel,
} from "@/lib/api";
import { LuPencil, LuTrash2 } from "react-icons/lu";
import IconAction from "@/components/IconAction";
import PageBar from "@/components/PageBar";
import {
  Button,
  Card,
  Heading,
  Input,
  Loading,
  Text,
  Textarea,
  toast,
} from "@/ui/index";
import {
  BannerField,
  BannerImage,
  type BannerChoice,
} from "@/components/BannerField";
import { DaysField, EVERY_DAY, LabeledField } from "@/components/fields";
import type { Locale } from "@/i18n/routing";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { formatDuration, parseDuration } from "@/lib/duration";
import { dateToLocalTime, weekdayLabels } from "@/lib/templates";
import {
  parseTemplatesMarkdown,
  serializeTemplatesMarkdown,
} from "@/lib/templateMarkdown";
import { countOrNull, isValidCount } from "@/lib/util";
import type { EventTemplate, Place } from "@/types/model";

type Draft = {
  title: string;
  description: string;
  days_of_week: number[];
  local_time: string;
  duration: string;
  capacity: string;
  reserve_capacity: string;
  announce: string;
  banner: BannerChoice | null;
  banner_url: string;
};

const MAX_ANNOUNCE_MINUTES = 30 * 24 * 60;

function emptyDraft(locale: Locale): Draft {
  return {
    title: "",
    description: "",
    days_of_week: [3],
    local_time: "19:00",
    duration: formatDuration(60, locale),
    capacity: "",
    reserve_capacity: "",
    announce: formatDuration(1440, locale),
    banner: null,
    banner_url: "",
  };
}

function templateToDraft(t: EventTemplate, locale: Locale): Draft {
  return {
    title: t.title,
    description: t.description ?? "",
    days_of_week: t.days_of_week,
    local_time: dateToLocalTime(new Date(t.local_time)),
    duration:
      t.duration_minutes == null
        ? ""
        : formatDuration(t.duration_minutes, locale),
    capacity: t.capacity?.toString() ?? "",
    reserve_capacity: t.reserve_capacity?.toString() ?? "",
    announce: formatDuration(t.announce_offset_minutes, locale),
    banner: t.banner ?? null,
    banner_url: "",
  };
}

/** Empty is allowed: the event then has no set length. */
function isValidDuration(raw: string): boolean {
  return raw.trim() === "" || (parseDuration(raw) ?? 0) >= 1;
}

function isValidAnnounce(raw: string): boolean {
  const minutes = parseDuration(raw);
  return minutes !== null && minutes <= MAX_ANNOUNCE_MINUTES;
}

/** The first problem, or null when the draft can be saved. */
function draftError(d: Draft) {
  const problem = <K extends string>(field: keyof Draft, message: K) => ({
    field,
    message,
  });
  if (!d.title.trim()) {
    return problem("title", "title_required");
  }
  if (d.days_of_week.length === 0) {
    return problem("days_of_week", "days_required");
  }
  if (!d.local_time) {
    return problem("local_time", "time_required");
  }
  if (!isValidDuration(d.duration)) {
    return problem("duration", "duration_hint");
  }
  if (!isValidCount(d.capacity)) {
    return problem("capacity", "number_invalid");
  }
  if (!isValidCount(d.reserve_capacity)) {
    return problem("reserve_capacity", "number_invalid");
  }
  if (!isValidAnnounce(d.announce)) {
    return problem("announce", "announce_hint");
  }
  const bannerUrl = d.banner_url.trim();
  if (bannerUrl && !bannerUrl.startsWith("https://")) {
    return problem("banner_url", "banner_invalid");
  }
  return null;
}

/** Call only when `draftError` is null. */
function draftToBody(d: Draft): CreateEventTemplateBody {
  return {
    title: d.title.trim(),
    description: d.description.trim() || null,
    days_of_week: d.days_of_week,
    local_time: d.local_time,
    duration_minutes: d.duration.trim() ? parseDuration(d.duration) : null,
    capacity: countOrNull(d.capacity),
    reserve_capacity: countOrNull(d.reserve_capacity),
    announce_offset_minutes: parseDuration(d.announce) ?? undefined,
    ...(d.banner_url.trim()
      ? { banner_url: d.banner_url.trim() }
      : { banner_id: d.banner?.id ?? null }),
  };
}

export function TemplateAdmin({
  place,
  initialTemplates,
}: {
  place: Place;
  initialTemplates: EventTemplate[];
}) {
  const t = useTranslations("templates");
  const ta = useTranslations("admin");
  const tc = useTranslations("calendar");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [showForm, setShowForm] = useState(initialTemplates.length === 0);

  const templates = initialTemplates;

  return (
    <Box w="full">
      <PageBar
        crumbs={[
          { label: ta("title"), href: "/admin" },
          { label: place.name, href: `/admin/places/${place.id}/calendar` },
        ]}
        title={tc("templates_link")}
      >
        {!showForm && (
          <Button size="sm" onClick={() => setShowForm(true)}>
            {t("add")}
          </Button>
        )}
      </PageBar>
      <VStack align="stretch" gap={3} p={4}>
        <Text muted fontSize="xs">
          {place.timezone} · {ta("template_count", { count: templates.length })}
        </Text>
        {showForm && (
          <TemplateForm
            placeId={place.id}
            heading={t("new")}
            submitLabel={t("create")}
            initial={emptyDraft(locale)}
            onSubmit={async (body) => {
              await api.templates.create(place.id, body);
              setShowForm(false);
              router.refresh();
              toast.success({ title: t("created") });
            }}
            onCancel={() => setShowForm(false)}
          />
        )}

        <TemplateMarkdownPanel
          place={place}
          templates={templates}
          onApplied={() => router.refresh()}
        />

        {templates.map((tpl) => (
          <TemplateRow
            key={tpl.id}
            template={tpl}
            onChanged={() => router.refresh()}
          />
        ))}
      </VStack>
    </Box>
  );
}

function TemplateForm({
  placeId,
  heading,
  hint,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
}: {
  placeId: string;
  heading: string;
  hint?: string;
  submitLabel: string;
  initial: Draft;
  onSubmit: (body: CreateEventTemplateBody) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations("templates");
  const [saved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const formRef = useRef<HTMLDivElement>(null);
  const confirmDiscard = useUnsavedChanges(
    JSON.stringify(draft) !== JSON.stringify(saved),
  );
  const [error, setError] = useState<ReturnType<typeof draftError>>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    const problem = draftError(draft);
    setError(problem);
    if (problem) {
      formRef.current
        ?.querySelector<HTMLElement>(`[name="${problem.field}"]`)
        ?.focus();
      return;
    }
    startTransition(async () => {
      try {
        await onSubmit(draftToBody(draft));
      } catch (e) {
        toast.error({ title: t("save_failed"), description: errorText(e) });
      }
    });
  };

  return (
    <Card.Root ref={formRef}>
      <Card.Header pb={2}>
        <Heading size="sm">{heading}</Heading>
        {hint && (
          <Text fontSize="xs" muted>
            {hint}
          </Text>
        )}
      </Card.Header>
      <Card.Body>
        <DraftForm placeId={placeId} draft={draft} onChange={setDraft} />
      </Card.Body>
      <Card.Footer>
        <HStack justify="end" w="full" gap={2} wrap="wrap">
          {error && (
            <Text role="alert" fontSize="sm" color="red.500" flex={1}>
              {t(error.message)}
            </Text>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              if (confirmDiscard()) {
                onCancel();
              }
            }}
            disabled={pending}
          >
            {t("cancel")}
          </Button>
          <Button onClick={submit} loading={pending} disabled={pending}>
            {submitLabel}
          </Button>
        </HStack>
      </Card.Footer>
    </Card.Root>
  );
}

function errorText(e: unknown): string | undefined {
  return e instanceof Error ? e.message : undefined;
}

function templatesToMarkdown(templates: EventTemplate[]): string {
  return serializeTemplatesMarkdown(
    templates.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      info_url: t.info_url,
      ...(t.banner?.kind === "URL" && t.banner.url
        ? { banner_url: t.banner.url }
        : {}),
      days_of_week: t.days_of_week,
      local_time: dateToLocalTime(new Date(t.local_time)),
      duration_minutes: t.duration_minutes,
      capacity: t.capacity,
      reserve_capacity: t.reserve_capacity,
      announce_offset_minutes: t.announce_offset_minutes,
      enabled: t.enabled,
    })),
  );
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function TemplateMarkdownPanel({
  place,
  templates,
  onApplied,
}: {
  place: Place;
  templates: EventTemplate[];
  onApplied: () => void;
}) {
  const t = useTranslations("templates");
  const [open, setOpen] = useState(false);
  const [markdown, setMarkdown] = useState("");
  const [pending, startTransition] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const confirmDiscard = useUnsavedChanges(
    open && markdown !== templatesToMarkdown(templates),
  );

  const openEditor = () => {
    if (!confirmDiscard()) {
      return;
    }
    setMarkdown(templatesToMarkdown(templates));
    setOpen(true);
  };

  const download = () => {
    const slug = place.name
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, "-")
      .replace(/^-|-$/g, "");
    downloadText(
      `${slug || "place"}-templates.md`,
      templatesToMarkdown(templates),
    );
  };

  const apply = () =>
    startTransition(async () => {
      const parsed = parseTemplatesMarkdown(markdown);
      if (!parsed.ok) {
        const first = parsed.errors[0];
        toast.error({
          title: first.line
            ? t("md_line", { line: first.line, message: first.message })
            : first.message,
          description:
            parsed.errors.length > 1
              ? t("md_more_errors", { count: parsed.errors.length - 1 })
              : undefined,
        });
        return;
      }

      const existingIds = new Set(templates.map((t) => t.id));
      let willUpdate = 0;
      let willCreate = 0;
      const kept = new Set<string>();
      for (const t of parsed.templates) {
        if (t.id && existingIds.has(t.id)) {
          willUpdate += 1;
          kept.add(t.id);
        } else {
          willCreate += 1;
        }
      }
      const willDelete = templates.filter((t) => !kept.has(t.id)).length;
      if (
        !confirm(
          t("md_confirm", {
            created: willCreate,
            updated: willUpdate,
            deleted: willDelete,
          }),
        )
      ) {
        return;
      }

      try {
        const result = await api.templates.importMarkdown(place.id, {
          markdown,
          prune: true,
        });
        toast.success({
          title: t("md_applied"),
          description: t("md_result", {
            created: result.created,
            updated: result.updated,
            deleted: result.deleted,
          }),
        });
        setOpen(false);
        onApplied();
      } catch (e) {
        toast.error({ title: t("md_failed"), description: errorText(e) });
      }
    });

  const onFile = (file: File | undefined) => {
    if (!file || !confirmDiscard()) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      setMarkdown(text);
      setOpen(true);
    };
    reader.onerror = () => {
      toast.error({ title: t("md_read_failed") });
    };
    reader.readAsText(file);
  };

  return (
    <Card.Root p={3}>
      <HStack justify="space-between" align="center" gap={2} wrap="wrap">
        <VStack align="start" gap={0}>
          <Heading size="sm">{t("md_title")}</Heading>
          <Text fontSize="xs" muted>
            {t("md_hint")}
          </Text>
        </VStack>
        <HStack gap={2} wrap="wrap">
          <Button size="sm" variant="outline" onClick={download}>
            {t("md_download")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileRef.current?.click()}
          >
            {t("md_upload")}
          </Button>
          <Button size="sm" variant="outline" onClick={openEditor}>
            {open ? t("md_reload") : t("md_edit")}
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".md,text/markdown,text/plain"
            hidden
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </HStack>
      </HStack>

      {open && (
        <VStack align="stretch" gap={2} pt={3}>
          <Textarea
            aria-label={t("md_title")}
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            fontFamily="mono"
            fontSize="sm"
            minH="280px"
            spellCheck={false}
          />
          <HStack justify="end" gap={2}>
            <Button
              variant="ghost"
              onClick={() => {
                if (confirmDiscard()) {
                  setOpen(false);
                }
              }}
              disabled={pending}
            >
              {t("cancel")}
            </Button>
            <Button onClick={apply} loading={pending} disabled={pending}>
              {t("md_apply")}
            </Button>
          </HStack>
        </VStack>
      )}
    </Card.Root>
  );
}

function DraftForm({
  placeId,
  draft,
  onChange,
}: {
  placeId: string;
  draft: Draft;
  onChange: (d: Draft) => void;
}) {
  const t = useTranslations("templates");
  const tc = useTranslations("calendar");
  const [banners, setBanners] = useState<BannerChoice[]>([]);
  useEffect(() => {
    let cancelled = false;
    api.places
      .banners(placeId)
      .then((rows) => {
        if (!cancelled) {
          setBanners(rows);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBanners([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [placeId]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    onChange({ ...draft, [k]: v });

  return (
    <VStack align="stretch" gap={3}>
      <LabeledField label={t("title")}>
        <Input
          name="title"
          value={draft.title}
          onChange={(e) => set("title", e.target.value)}
          placeholder={t("title_placeholder")}
        />
      </LabeledField>

      <LabeledField label={t("description")} hint={t("description_hint")}>
        <Textarea
          name="description"
          rows={4}
          value={draft.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </LabeledField>

      <BannerField
        banner={draft.banner}
        banners={banners}
        url={draft.banner_url}
        labels={{
          label: t("banner"),
          hint: t("banner_hint"),
          url: tc("banner_url"),
          clear: tc("banner_clear"),
          previous: tc("banner_previous"),
          invalid: tc("banner_invalid"),
        }}
        onChange={({ banner, url }) =>
          onChange({ ...draft, banner, banner_url: url })
        }
      />

      <DaysField
        value={draft.days_of_week}
        onChange={(days) => set("days_of_week", days)}
      />

      <HStack gap={3} align="start">
        <LabeledField label={t("time")}>
          <Input
            type="time"
            name="local_time"
            value={draft.local_time}
            onChange={(e) => set("local_time", e.target.value)}
          />
        </LabeledField>
        <LabeledField
          label={t("duration")}
          hint={t("duration_hint")}
          invalid={!isValidDuration(draft.duration)}
        >
          <Input
            name="duration"
            value={draft.duration}
            onChange={(e) => set("duration", e.target.value)}
          />
        </LabeledField>
      </HStack>

      <HStack gap={3} align="start">
        <LabeledField label={t("capacity")}>
          <Input
            inputMode="numeric"
            name="capacity"
            value={draft.capacity}
            placeholder="∞"
            onChange={(e) => set("capacity", e.target.value)}
          />
        </LabeledField>
        <LabeledField label={t("reserve")}>
          <Input
            inputMode="numeric"
            name="reserve_capacity"
            value={draft.reserve_capacity}
            placeholder="∞"
            onChange={(e) => set("reserve_capacity", e.target.value)}
          />
        </LabeledField>
      </HStack>

      <LabeledField
        label={t("announce")}
        hint={t("announce_hint")}
        invalid={!isValidAnnounce(draft.announce)}
      >
        <Input
          name="announce"
          value={draft.announce}
          onChange={(e) => set("announce", e.target.value)}
        />
      </LabeledField>
    </VStack>
  );
}

function TemplateRow({
  template,
  onChanged,
}: {
  template: EventTemplate;
  onChanged: () => void;
}) {
  const t = useTranslations("templates");
  const locale = useLocale() as Locale;
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const labels = weekdayLabels(locale);
  const announce = template.announce_offset_minutes;
  const summary = [
    `${
      template.days_of_week.length === EVERY_DAY.length
        ? t("every_day")
        : template.days_of_week.map((d) => labels[d - 1]).join(", ")
    } ${dateToLocalTime(new Date(template.local_time))}`,
    template.duration_minutes != null &&
      formatDuration(template.duration_minutes, locale),
    template.capacity != null &&
      t("summary_capacity", { count: template.capacity }),
    template.reserve_capacity != null &&
      t("summary_reserve", { count: template.reserve_capacity }),
    announce === 0
      ? t("summary_announce_now")
      : t("summary_announce", { duration: formatDuration(announce, locale) }),
  ].filter(Boolean);

  const toggle = (next: boolean) =>
    startTransition(async () => {
      try {
        await api.templates.update(template.id, { enabled: next });
        onChanged();
      } catch (e) {
        toast.error({ title: t("save_failed"), description: errorText(e) });
      }
    });

  const remove = () =>
    startTransition(async () => {
      if (!confirm(t("confirm_delete", { title: template.title }))) {
        return;
      }
      try {
        await api.templates.remove(template.id);
        onChanged();
        toast.success({ title: t("deleted") });
      } catch (e) {
        toast.error({ title: t("delete_failed"), description: errorText(e) });
      }
    });

  if (editing) {
    return (
      <TemplateForm
        placeId={template.place_id}
        heading={t("edit_title")}
        hint={t("edit_hint")}
        submitLabel={t("save")}
        initial={templateToDraft(template, locale)}
        onSubmit={async (body) => {
          await api.templates.update(template.id, body);
          setEditing(false);
          onChanged();
          toast.success({ title: t("saved") });
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <Card.Root p={3} opacity={template.enabled ? 1 : 0.6}>
      <HStack justify="space-between" align="start" w="full" gap={3}>
        <VStack align="start" gap={2} flex={1}>
          <BannerImage banner={template.banner} />
          <Heading size="sm">{template.title}</Heading>
          <Text fontSize="xs" muted>
            {summary.join(" · ")}
          </Text>
        </VStack>
        <HStack gap={2}>
          <Switch.Root
            checked={template.enabled}
            disabled={pending}
            onCheckedChange={(d) => toggle(d.checked)}
          >
            <Switch.HiddenInput aria-label={t("enabled")} />
            <Switch.Control />
          </Switch.Root>
          <IconAction
            label={t("edit")}
            onClick={() => setEditing(true)}
            disabled={pending}
          >
            <LuPencil />
          </IconAction>
          <IconAction
            label={t("delete")}
            colorPalette="red"
            onClick={remove}
            disabled={pending}
          >
            <LuTrash2 />
          </IconAction>
        </HStack>
      </HStack>
      <TemplateChannels templateId={template.id} />
    </Card.Root>
  );
}

function TemplateChannels({ templateId }: { templateId: string }) {
  const t = useTranslations("templates");
  const [channels, setChannels] = useState<TemplateChannel[] | null>(null);
  const [target, setTarget] = useState("");
  const [label, setLabel] = useState("");
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    () =>
      startTransition(async () => {
        try {
          const rows = await api.templates.channels.list(templateId);
          setChannels(rows);
        } catch (e) {
          setChannels((prev) => prev ?? []);
          toast.error({
            title: t("channels_failed"),
            description: errorText(e),
          });
        }
      }),
    [templateId, t],
  );

  useEffect(() => {
    load();
  }, [load]);

  const add = () =>
    startTransition(async () => {
      const trimmed = target.trim();
      if (!trimmed) {
        toast.error({ title: t("channel_id_required") });
        return;
      }
      try {
        await api.templates.channels.upsert(templateId, {
          type: "TELEGRAM",
          target: trimmed,
          label: label.trim() || null,
        });
        setTarget("");
        setLabel("");
        load();
        toast.success({ title: t("channel_saved") });
      } catch (e) {
        toast.error({
          title: t("channel_save_failed"),
          description: errorText(e),
        });
      }
    });

  const removeChannel = (channel: TemplateChannel) =>
    startTransition(async () => {
      const name = channel.label ?? channel.target;
      if (!confirm(t("confirm_channel_remove", { channel: name }))) {
        return;
      }
      try {
        await api.templates.channels.remove(templateId, channel.id);
        load();
      } catch (e) {
        toast.error({
          title: t("channel_remove_failed"),
          description: errorText(e),
        });
      }
    });

  return (
    <VStack align="stretch" gap={2} pt={2} borderTopWidth="1px">
      <Text fontSize="xs" muted>
        {t("channels")}
      </Text>
      {channels === null ? (
        <Loading p={1} />
      ) : channels.length === 0 ? (
        <Text fontSize="xs" muted>
          {t("channels_empty")}
        </Text>
      ) : (
        channels.map((ch) => (
          <HStack key={ch.id} justify="space-between" fontSize="sm">
            <Text>
              {ch.label ? `${ch.label} · ` : ""}
              <code>{ch.target}</code>
            </Text>
            <IconAction
              label={t("channel_remove")}
              colorPalette="red"
              onClick={() => removeChannel(ch)}
              disabled={pending}
            >
              <LuTrash2 />
            </IconAction>
          </HStack>
        ))
      )}
      <HStack gap={2}>
        <Input
          size="sm"
          aria-label={t("channel_id")}
          placeholder={t("channel_id")}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <Input
          size="sm"
          aria-label={t("channel_label")}
          placeholder={t("channel_label")}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Button size="sm" onClick={add} loading={pending} disabled={pending}>
          {t("channel_add")}
        </Button>
      </HStack>
    </VStack>
  );
}
