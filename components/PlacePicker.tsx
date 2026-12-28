"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Box,
  CloseButton,
  createListCollection,
  Drawer,
  HStack,
  IconButton,
  Portal,
  Separator,
  Spinner,
} from "@chakra-ui/react";
import { FiInfo } from "react-icons/fi";
import { FaMapMarkerAlt as LocationIcon } from "react-icons/fa";
import { Link, Text, Tooltip, Select } from "@/ui/index";
import type { Place } from "@/types/model";
import type { TranslateFn } from "@/types/misc";

type PlaceWithChats = Place & { chats: { name: string; url: string }[] };

type Props = {
  places: PlaceWithChats[];
  currentId: string;
};

export default function PlacePicker({ places, currentId }: Props) {
  const router = useRouter();
  const params = useSearchParams();
  const t = useTranslations("place_picker");
  const [pending, startTransition] = useTransition();
  const [showInfo, setShowInfo] = useState(false);

  const collection = useMemo(
    () =>
      createListCollection({
        items: places.map((p) => ({ value: p.id, label: p.name })),
      }),
    [places],
  );

  const selectedPlace = useMemo(() => {
    return places.find((p) => p.id === currentId);
  }, [currentId, places]);

  return (
    <HStack data-testid="place-picker">
      <Select.Root
        collection={collection}
        size="sm"
        value={[currentId]}
        onValueChange={(e) => {
          const p = new URLSearchParams(params);
          p.set("place", e.value[0]);
          startTransition(() => router.push(`/?${p.toString()}`));
        }}
      >
        <Select.HiddenSelect />
        <HStack gap={1}>
          <Select.Label>
            <Text>{t("label")}:&nbsp;</Text>
          </Select.Label>
          <Select.Control w="full" aria-busy={pending}>
            <Select.Trigger>
              <Select.ValueText placeholder={t("select")} />
            </Select.Trigger>
            <Select.IndicatorGroup>
              {pending && <Spinner size="xs" />}
              <Select.Indicator />
            </Select.IndicatorGroup>
          </Select.Control>
          <Drawer.Root
            open={showInfo}
            onOpenChange={(e) => setShowInfo(e.open)}
            placement="bottom"
          >
            <Drawer.Backdrop />
            <Tooltip
              content={selectedPlace ? t("quick_info_title") : t("select")}
            >
              <IconButton
                aria-label={t("quick_info_title")}
                size="sm"
                variant="ghost"
                onClick={() => setShowInfo(!showInfo)}
                disabled={!selectedPlace}
              >
                <FiInfo />
              </IconButton>
            </Tooltip>
            <Drawer.Positioner>
              <Drawer.Content>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Drawer.CloseTrigger>
                <Drawer.Header>
                  <Drawer.Title textAlign="center">
                    {t("quick_info_title")}
                  </Drawer.Title>
                </Drawer.Header>
                <Drawer.Body>
                  {selectedPlace ? (
                    <PlaceInfo t={t} place={selectedPlace} />
                  ) : null}
                </Drawer.Body>
              </Drawer.Content>
            </Drawer.Positioner>
          </Drawer.Root>
        </HStack>
        <Portal>
          <Select.Positioner>
            <Select.Content>
              {collection.items.map((framework) => (
                <Select.Item item={framework} key={framework.value}>
                  <Text>{framework.label}</Text>
                  <Select.ItemIndicator />
                </Select.Item>
              ))}
            </Select.Content>
          </Select.Positioner>
        </Portal>
      </Select.Root>
    </HStack>
  );
}

// TODO render info_url as website icon
function PlaceInfo({ t, place }: { t: TranslateFn; place: PlaceWithChats }) {
  return (
    <>
      {place ? (
        <Box p={3}>
          {place.description && (
            <Text as="pre" mb={3}>
              {place.description}
            </Text>
          )}
          <Separator my={3} />
          {/* TODO determine if it is URL then display this way */}
          {!!place.location && (
            <Text>
              <b>{t("local_label")}:</b>{" "}
              <span>
                <Tooltip content={place.location}>
                  <IconButton
                    asChild
                    aria-label={t("open_map")}
                    size="sm"
                    variant="ghost"
                  >
                    <a
                      href={place.location}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <LocationIcon />
                    </a>
                  </IconButton>
                </Tooltip>
              </span>
            </Text>
          )}
          {place.chats.map((chat) => (
            <Text key={chat.url}>
              <b>{t("chat_label")}:</b>{" "}
              <Link href={chat.url} target="_blank" rel="noopener noreferrer">
                {chat.name}
              </Link>
            </Text>
          ))}
        </Box>
      ) : (
        <Text muted>{t("select")}</Text>
      )}
    </>
  );
}
