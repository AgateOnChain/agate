"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { openHere } from "@/lib/client/look";

/** A link inside Agate. From one address to the next it stays on the page and changes only what is looked up. */
export default function Link({ href, ...rest }: Omit<ComponentProps<typeof NextLink>, "href"> & { href: string }) {
  return (
    <NextLink
      href={href}
      onNavigate={(e) => {
        if (openHere(href)) e.preventDefault();
      }}
      {...rest}
    />
  );
}
