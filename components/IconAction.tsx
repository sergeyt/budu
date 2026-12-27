"use client";

import { IconButton, type IconButtonProps } from "@chakra-ui/react";
import { Tooltip } from "@/ui/index";

type Props = IconButtonProps & {
  /** Tooltip, and the name screen readers announce. */
  label: string;
  /** Makes it a link. */
  href?: string;
};

/** A small action shown only as an icon. */
export default function IconAction({ label, href, children, ...rest }: Props) {
  return (
    <Tooltip content={label}>
      <IconButton
        size="sm"
        variant="ghost"
        colorPalette="blue"
        aria-label={label}
        asChild={href !== undefined}
        {...rest}
      >
        {href === undefined ? children : <a href={href}>{children}</a>}
      </IconButton>
    </Tooltip>
  );
}
