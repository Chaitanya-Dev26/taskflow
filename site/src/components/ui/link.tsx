"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Next.js changes the page, but links within a page are handled here. Next.js 16.4.6 ignores a link
 * to the place that is already in the address bar, and then opens the next page at the wrong height.
 */
export const Link = ({ onClick, ...props }: ComponentProps<typeof NextLink>) => (
  <NextLink
    {...props}
    onClick={(e) => {
      onClick?.(e);
      const { href, pathname, hash } = e.currentTarget;
      const inNewTab = e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
      if (pathname !== location.pathname || inNewTab) return;

      e.preventDefault();
      if (href !== location.href) history.pushState(null, "", href);
      if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
      else window.scrollTo({ top: 0 });
    }}
  />
);
