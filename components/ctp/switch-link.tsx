"use client";

import Link from "next/link";
import { useEffect, type ComponentProps } from "react";

/** The page that room was kept for. */
let keptFor: string | null = null;

/**
 * A link that changes what the page shows, like another section, week or sprint. The page stays where it is, so the next pick is under the same
 * finger. When there's less to show, the page keeps its height, because the browser would move everything down otherwise.
 */
export function SwitchLink({ href, onClick, ...props }: Omit<ComponentProps<typeof Link>, "href" | "scroll"> & { href: string }) {
  useEffect(
    () => () => {
      // After the address changed. Another page starts with its own height.
      setTimeout(() => {
        const main = document.getElementById("main");
        if (main && keptFor !== null && keptFor !== window.location.pathname) {
          main.style.minHeight = "";
          keptFor = null;
        }
      });
    },
    [],
  );
  return (
    <Link
      {...props}
      href={href}
      scroll={false}
      onClick={(event) => {
        onClick?.(event);
        const main = document.getElementById("main");
        if (!main || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
        keptFor = new URL(href, window.location.href).pathname;
        main.style.minHeight = `${Math.ceil(window.innerHeight - main.getBoundingClientRect().top)}px`;
      }}
    />
  );
}
