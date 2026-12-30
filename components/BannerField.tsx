"use client";

import { useState } from "react";
import { Box, HStack, VStack } from "@chakra-ui/react";
import { Button, Input, Text } from "@/ui/index";

export type BannerChoice = {
  id: string;
  kind: "URL" | "TELEGRAM";
  url: string | null;
};

export function bannerImageSrc(
  banner: { id: string; kind: string; url?: string | null } | null | undefined,
): string | null {
  if (!banner) {
    return null;
  }
  if (banner.kind === "URL" && banner.url) {
    return banner.url;
  }
  return `/api/banners/${banner.id}`;
}

export function BannerImage({
  banner,
}: {
  banner: BannerChoice | null | undefined;
}) {
  const src = bannerImageSrc(banner);
  if (!src) {
    return null;
  }
  return (
    // Hosts are chosen by each club, so this cannot go through next/image.
    // biome-ignore lint/performance/noImgElement: arbitrary banner host
    <img
      src={src}
      alt=""
      style={{
        width: "100%",
        maxHeight: 240,
        objectFit: "cover",
        borderRadius: 8,
      }}
    />
  );
}

/**
 * Paste an https image link or pick a banner this place already used.
 * A new link is reported as `url`. A pick or a clear is reported as `id`.
 */
export function BannerField({
  banner,
  banners,
  url,
  labels,
  onChange,
}: {
  banner: BannerChoice | null;
  banners: BannerChoice[];
  url: string;
  labels: {
    label: string;
    hint: string;
    url: string;
    clear: string;
    previous: string;
    invalid: string;
  };
  onChange: (next: { banner: BannerChoice | null; url: string }) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const preview = url.trim().startsWith("https://")
    ? { id: "", kind: "URL" as const, url: url.trim() }
    : banner;

  const choose = (next: BannerChoice | null) => {
    setError(null);
    onChange({ banner: next, url: "" });
  };

  return (
    <VStack align="stretch" gap={2}>
      <Text fontSize="sm" fontWeight="medium">
        {labels.label}
      </Text>
      <BannerImage banner={preview} />
      <Input
        name="banner_url"
        value={url}
        placeholder={labels.url}
        aria-label={labels.url}
        onChange={(e) => {
          setError(null);
          onChange({ banner, url: e.target.value });
        }}
        onBlur={() => {
          const trimmed = url.trim();
          if (trimmed && !trimmed.startsWith("https://")) {
            setError(labels.invalid);
          }
        }}
      />
      <Text fontSize="xs" muted>
        {labels.hint}
      </Text>
      {error && (
        <Text role="alert" fontSize="sm" color="red.500">
          {error}
        </Text>
      )}
      {banners.length > 0 && (
        <Box>
          <Text fontSize="xs" muted mb={1}>
            {labels.previous}
          </Text>
          <HStack gap={2} overflowX="auto" align="stretch">
            {banners.map((item) => (
              <Button
                key={item.id}
                type="button"
                size="sm"
                variant={item.id === banner?.id && !url ? "solid" : "outline"}
                onClick={() => choose(item)}
                minW="72px"
                h="72px"
                p={0}
                overflow="hidden"
                aria-label={item.url ?? item.id}
              >
                {/* biome-ignore lint/performance/noImgElement: arbitrary banner host */}
                <img
                  src={bannerImageSrc(item) ?? ""}
                  alt=""
                  style={{ width: 72, height: 72, objectFit: "cover" }}
                />
              </Button>
            ))}
          </HStack>
        </Box>
      )}
      {(banner || url) && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          alignSelf="start"
          onClick={() => choose(null)}
        >
          {labels.clear}
        </Button>
      )}
    </VStack>
  );
}
