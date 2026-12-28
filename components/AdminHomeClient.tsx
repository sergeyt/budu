"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Box, HStack, VStack } from "@chakra-ui/react";
import {
  LuArchive,
  LuArchiveRestore,
  LuCalendarClock,
  LuMessageCircle,
  LuPencil,
  LuRepeat,
  LuTrash2,
} from "react-icons/lu";
import { ApiError } from "@budu/api-client";
import IconAction from "@/components/IconAction";
import PageBar from "@/components/PageBar";
import SettingsLink from "@/components/SettingsLink";
import { api } from "@/lib/api";
import { Card, Heading, Link, Text, toast } from "@/ui/index";

export type AdminPlaceRow = {
  id: string;
  name: string;
  timezone: string;
  archived: boolean;
  /** Has events or bookings, also past ones. */
  hasHistory: boolean;
};

export default function AdminHomeClient({
  places,
  isSuperAdmin,
}: {
  places: AdminPlaceRow[];
  isSuperAdmin: boolean;
}) {
  const t = useTranslations("place_form");
  const ta = useTranslations("admin");
  const tc = useTranslations("common");
  const active = places.filter((p) => !p.archived);
  const archived = places.filter((p) => p.archived);
  return (
    <Box w="full">
      <PageBar crumbs={[{ label: tc("home"), href: "/" }]} title={ta("title")}>
        {isSuperAdmin && (
          <Link href="/admin/places/new" data-testid="admin-add-place">
            {t("add")}
          </Link>
        )}
        <SettingsLink />
      </PageBar>
      <VStack align="stretch" gap={4} p={4}>
        {places.length === 0 ? (
          <Card.Root>
            <Card.Body>
              <Text muted fontSize="sm" data-testid="admin-empty">
                {ta("empty")}
              </Text>
            </Card.Body>
          </Card.Root>
        ) : (
          <VStack align="stretch" gap={2}>
            {active.map((p) => (
              <PlaceRow key={p.id} place={p} isSuperAdmin={isSuperAdmin} />
            ))}
          </VStack>
        )}
        {archived.length > 0 && (
          <VStack
            as="section"
            aria-label={ta("archived")}
            align="stretch"
            gap={2}
          >
            <Heading size="sm" as="h2">
              {ta("archived")}
            </Heading>
            {archived.map((p) => (
              <PlaceRow key={p.id} place={p} isSuperAdmin={isSuperAdmin} />
            ))}
          </VStack>
        )}
      </VStack>
    </Box>
  );
}

function PlaceRow({
  place,
  isSuperAdmin,
}: {
  place: AdminPlaceRow;
  isSuperAdmin: boolean;
}) {
  const t = useTranslations("place_form");
  const ta = useTranslations("admin");
  const tc = useTranslations("calendar");
  const tb = useTranslations("booking_admin");
  const th = useTranslations("place_chats");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const { id, name } = place;
  const base = `/admin/places/${id}`;

  const run = (
    action: () => Promise<unknown>,
    done: "place_archived" | "place_restored" | "place_deleted",
  ) =>
    startTransition(async () => {
      try {
        await action();
        toast.success({ title: ta(done) });
      } catch (e) {
        const code = e instanceof ApiError ? e.code : undefined;
        toast.error({
          title:
            code === "PLACE_IN_USE"
              ? ta("place_in_use")
              : code === "PLACE_HAS_HISTORY"
                ? ta("place_has_history")
                : t("save_failed"),
        });
      }
      router.refresh();
    });

  const remove = () => {
    if (!place.hasHistory) {
      if (confirm(ta("confirm_delete_place", { place: name }))) {
        run(() => api.places.remove(id), "place_deleted");
      }
      return;
    }
    const typed = prompt(ta("confirm_delete_used", { place: name }));
    if (typed === null) {
      return;
    }
    if (typed.trim() !== name) {
      toast.error({ title: ta("name_mismatch") });
      return;
    }
    run(() => api.places.remove(id, name), "place_deleted");
  };

  return (
    <Card.Root p={3}>
      <HStack justify="space-between" wrap="wrap" gap={2}>
        <VStack align="start" gap={0}>
          {place.archived ? (
            <Text muted>{name}</Text>
          ) : (
            <Link href={`${base}/calendar`} data-testid="admin-calendar-link">
              {ta("calendar_link", { place: name })}
            </Link>
          )}
          <Text muted fontSize="xs">
            {place.timezone}
          </Text>
        </VStack>
        <HStack gap={1} ml="auto">
          {!place.archived && (
            <>
              <IconAction
                label={tc("templates_link")}
                href={`${base}/templates`}
                data-testid="admin-templates-link"
              >
                <LuRepeat />
              </IconAction>
              <IconAction
                label={tb("settings_link")}
                href={`${base}/booking/settings`}
                data-testid="admin-booking-link"
              >
                <LuCalendarClock />
              </IconAction>
              <IconAction
                label={th("title")}
                href={`${base}/chats`}
                data-testid="admin-chats-link"
              >
                <LuMessageCircle />
              </IconAction>
            </>
          )}
          {isSuperAdmin && !place.archived && (
            <>
              <IconAction
                label={t("edit")}
                href={`${base}/edit`}
                data-testid="admin-edit-place"
              >
                <LuPencil />
              </IconAction>
              <IconAction
                label={ta("archive")}
                disabled={pending}
                onClick={() => {
                  if (confirm(ta("confirm_archive", { place: name }))) {
                    run(() => api.places.archive(id), "place_archived");
                  }
                }}
              >
                <LuArchive />
              </IconAction>
            </>
          )}
          {isSuperAdmin && place.archived && (
            <IconAction
              label={ta("restore")}
              disabled={pending}
              onClick={() =>
                run(() => api.places.restore(id), "place_restored")
              }
            >
              <LuArchiveRestore />
            </IconAction>
          )}
          {isSuperAdmin && (
            <IconAction
              label={ta("delete_place")}
              colorPalette="red"
              disabled={pending}
              onClick={remove}
            >
              <LuTrash2 />
            </IconAction>
          )}
        </HStack>
      </HStack>
    </Card.Root>
  );
}
