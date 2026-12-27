"use client";

import { Fragment, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Breadcrumb, HStack } from "@chakra-ui/react";
import { Heading } from "@/ui/index";

/**
 * Top of a page: where it is, and its main actions. Crumbs are plain links,
 * because only a full page load warns about unsaved changes.
 */
export default function PageBar({
  crumbs,
  title,
  children,
}: {
  crumbs: { label: string; href: string }[];
  title: string;
  /** Actions, shown on the right. */
  children?: ReactNode;
}) {
  const t = useTranslations("common");
  return (
    <HStack
      position="sticky"
      top={0}
      zIndex="docked"
      justify="space-between"
      wrap="wrap"
      gap={2}
      minH={14}
      px={4}
      py={2}
      bg="bg.page"
      borderBottomWidth="1px"
    >
      <Breadcrumb.Root aria-label={t("breadcrumbs")} minW={0}>
        <Breadcrumb.List flexWrap="wrap">
          {crumbs.map(({ label, href }) => (
            <Fragment key={href}>
              <Breadcrumb.Item>
                <Breadcrumb.Link href={href}>{label}</Breadcrumb.Link>
              </Breadcrumb.Item>
              <Breadcrumb.Separator />
            </Fragment>
          ))}
          <Breadcrumb.Item minW={0}>
            <Heading
              as="h1"
              size="md"
              aria-current="page"
              wordBreak="break-word"
              data-testid="page-title"
            >
              {title}
            </Heading>
          </Breadcrumb.Item>
        </Breadcrumb.List>
      </Breadcrumb.Root>
      {children && (
        <HStack gap={2} ml="auto" wrap="wrap" justify="end">
          {children}
        </HStack>
      )}
    </HStack>
  );
}
