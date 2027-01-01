"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import {
  Box,
  Drawer,
  CloseButton,
  Field,
  HStack,
  VStack,
} from "@chakra-ui/react";
import {
  Button,
  Heading,
  Input,
  Loading,
  Text,
  Textarea,
  toast,
} from "@/ui/index";
import { ApiError } from "@budu/api-client";
import { formatEventDate, toDateTimeInput } from "@/lib/format";
import { api } from "@/lib/api";
import { countOrNull, isValidCount } from "@/lib/util";
import type { EventStatus, Registration, WorldEvent } from "@/types/model";
import { useUnsavedChanges } from "@/lib/hooks/useUnsavedChanges";
import { useEventRegistration } from "@/lib/hooks/useEventRegistration";
import {
  BannerField,
  BannerImage,
  type BannerChoice,
} from "@/components/BannerField";
import RegistrationCta from "@/components/RegistrationCta";
import ParticipantLists, {
  type ParticipantRow,
} from "@/components/ParticipantLists";

export type EventDetailData = {
  id: string;
  title: string;
  description?: string | null;
  start_at: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
  status?: string;
  cancel_reason?: string | null;
  place_timezone: string;
  place_id?: string;
  banner?: BannerChoice | null;
  participants: ParticipantRow[];
};

const START_ERRORS: Record<string, string> = {
  START_IN_PAST: "start_in_past",
  EVENT_TIME_TAKEN: "time_taken",
  EVENT_TIME_BOOKED: "time_booked",
};

type Props = {
  open: boolean;
  onClose: () => void;
  event: EventDetailData | null;
  loading?: boolean;
  isAdmin?: boolean;
  onUpdated?: () => void;
};

export default function EventDetailDrawer({
  open,
  onClose,
  event,
  loading,
  isAdmin = false,
  onUpdated,
}: Props) {
  const t = useTranslations("calendar");
  const tr = useTranslations("register");
  const locale = useLocale();
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [startAt, setStartAt] = useState("");
  const [capacity, setCapacity] = useState("");
  const [banner, setBanner] = useState<BannerChoice | null>(null);
  const [bannerUrl, setBannerUrl] = useState("");
  const [banners, setBanners] = useState<BannerChoice[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (event) {
      setParticipants(event.participants);
      setTitle(event.title);
      setDescription(event.description ?? "");
      setStartAt(toDateTimeInput(event.start_at, event.place_timezone));
      setCapacity(event.capacity?.toString() ?? "");
      setBanner(event.banner ?? null);
      setBannerUrl("");
      setEditing(false);
      setCancelOpen(false);
      setCancelReason("");
    }
  }, [event]);

  useEffect(() => {
    if (!open || !isAdmin || !event?.place_id) {
      return;
    }
    let cancelled = false;
    api.places
      .banners(event.place_id)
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
  }, [open, isAdmin, event?.place_id]);

  const savedStart = event
    ? toDateTimeInput(event.start_at, event.place_timezone)
    : "";

  const confirmDiscard = useUnsavedChanges(
    open &&
      !!event &&
      ((editing &&
        (title !== event.title ||
          description !== (event.description ?? "") ||
          startAt !== savedStart ||
          capacity !== (event.capacity?.toString() ?? "") ||
          banner?.id !== (event.banner?.id ?? undefined) ||
          bannerUrl !== "")) ||
        (cancelOpen && cancelReason !== "")),
  );

  const worldEvent: WorldEvent | null = useMemo(() => {
    if (!event) {
      return null;
    }
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      start_at: event.start_at,
      duration_minutes: event.duration_minutes,
      capacity: event.capacity,
      reserve_capacity: event.reserve_capacity,
      status: event.status as EventStatus | undefined,
      regs: participants.map((p) => ({
        id: p.id ?? `${p.user_id}`,
        user_id: p.user_id,
        status: p.status as Registration["status"],
        created_at: p.created_at ?? new Date().toISOString(),
        user: p.user ?? { name: p.display_name },
      })),
    };
  }, [event, participants]);

  const reg = useEventRegistration(worldEvent, userId, {
    onRegsChange: (regs) => {
      setParticipants(
        regs.map((r) => ({
          id: r.id,
          user_id: r.user_id,
          status: r.status,
          created_at: r.created_at,
          display_name: r.user?.name ?? undefined,
          user: r.user,
        })),
      );
    },
  });

  const when = event
    ? formatEventDate(event.start_at, {
        t: tr,
        locale,
        timezone: event.place_timezone,
      })
    : "";

  const signInHref = event ? `/?event=${encodeURIComponent(event.id)}` : "/";

  const saveEdit = async () => {
    if (!event) {
      return;
    }
    if (!isValidCount(capacity)) {
      toast.error({ title: t("number_invalid") });
      return;
    }
    const newDescription = description || null;
    const newCapacity = countOrNull(capacity);
    const trimmedUrl = bannerUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith("https://")) {
      toast.error({ title: t("banner_invalid") });
      return;
    }
    setSaving(true);
    try {
      await api.events.update(event.id, {
        // Only what was edited, so it can't undo another admin's change.
        ...(title !== event.title && { title }),
        ...(newDescription !== (event.description || null) && {
          description: newDescription,
        }),
        ...(startAt !== savedStart && { start_at: startAt }),
        ...(newCapacity !== (event.capacity ?? null) && {
          capacity: newCapacity,
        }),
        ...(trimmedUrl ? { banner_url: trimmedUrl } : {}),
        ...(!trimmedUrl && (banner?.id ?? null) !== (event.banner?.id ?? null)
          ? { banner_id: banner?.id ?? null }
          : {}),
      });
      toast.success({ title: t("saved") });
      setEditing(false);
      onUpdated?.();
    } catch (e) {
      const key =
        e instanceof ApiError && e.code ? START_ERRORS[e.code] : undefined;
      toast.error({
        title: key ? t(key) : e instanceof Error ? e.message : t("save_failed"),
      });
    } finally {
      setSaving(false);
    }
  };

  const confirmCancel = async () => {
    if (!event) {
      return;
    }
    setSaving(true);
    try {
      await api.events.cancel(event.id, { reason: cancelReason });
      toast.success({ title: t("cancelled") });
      setCancelOpen(false);
      onClose();
      onUpdated?.();
    } catch (e) {
      toast.error({
        title: e instanceof Error ? e.message : t("cancel_failed"),
      });
    } finally {
      setSaving(false);
    }
  };

  const cancelled = event?.status === "CANCELLED";

  return (
    <Drawer.Root
      open={open}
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
        <Drawer.Content data-testid="event-drawer">
          <Drawer.CloseTrigger asChild>
            <CloseButton size="sm" />
          </Drawer.CloseTrigger>
          <Drawer.Header>
            <Drawer.Title>{event?.title ?? t("event")}</Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            {loading || !open ? (
              <Loading />
            ) : !event ? (
              <Text role="alert">{t("event_load_failed")}</Text>
            ) : (
              <VStack align="stretch" gap={4}>
                {!editing && <BannerImage banner={event.banner} />}
                <Text muted>{when}</Text>
                {cancelled && (
                  <Box
                    borderWidth="1px"
                    rounded="md"
                    p={3}
                    borderColor="red.300"
                  >
                    <Text fontWeight="medium" color="red.600">
                      {t("cancelled_banner")}
                    </Text>
                    {event.cancel_reason && (
                      <Text fontSize="sm" mt={1}>
                        {event.cancel_reason}
                      </Text>
                    )}
                  </Box>
                )}

                {editing ? (
                  <VStack align="stretch" gap={2}>
                    <Input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      aria-label={t("field_title")}
                      placeholder={t("field_title")}
                    />
                    <Textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      aria-label={t("description")}
                      placeholder={t("description")}
                      rows={4}
                    />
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
                    <Input
                      inputMode="numeric"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      aria-label={t("capacity")}
                      placeholder={t("capacity_unlimited")}
                    />
                    <HStack>
                      <Button
                        onClick={saveEdit}
                        loading={saving}
                        disabled={!startAt}
                        variant="success"
                      >
                        {t("save")}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setEditing(false)}
                      >
                        {t("discard")}
                      </Button>
                    </HStack>
                  </VStack>
                ) : (
                  event.description && (
                    <Text whiteSpace="pre-wrap">{event.description}</Text>
                  )
                )}

                {!cancelled && (
                  <RegistrationCta
                    state={reg}
                    stableLabels
                    signedOut={!userId}
                    signInHref={signInHref}
                  />
                )}

                {isAdmin && !cancelled && !editing && (
                  <HStack>
                    <Button variant="outline" onClick={() => setEditing(true)}>
                      {t("edit")}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => setCancelOpen(true)}
                    >
                      {t("cancel_event")}
                    </Button>
                  </HStack>
                )}

                {cancelOpen && (
                  <VStack align="stretch" gap={2}>
                    <Heading size="sm">{t("cancel_reason_title")}</Heading>
                    <Textarea
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      aria-label={t("cancel_reason_title")}
                      placeholder={t("cancel_reason_placeholder")}
                      rows={3}
                    />
                    <HStack>
                      <Button
                        variant="danger"
                        loading={saving}
                        disabled={cancelReason.trim().length < 3}
                        onClick={confirmCancel}
                      >
                        {t("confirm_cancel")}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setCancelOpen(false)}
                      >
                        {t("discard")}
                      </Button>
                    </HStack>
                  </VStack>
                )}

                <Box>
                  <Heading size="sm" mb={2}>
                    {t("participants")}
                  </Heading>
                  <ParticipantLists
                    participants={participants}
                    highlightUserId={userId}
                  />
                </Box>
              </VStack>
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Positioner>
    </Drawer.Root>
  );
}
