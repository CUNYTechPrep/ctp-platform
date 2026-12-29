"use client";

import Link from "next/link";
import { useEffect, type ComponentProps } from "react";

/** The page that room was kept for. */
let keptFor: string | null = null;
/** The address of the link they used, until the page shows it. */
let used: string | null = null;

const STATUS = "switch-status";

/** Says to a screen reader what a switch changed the page to, because the title stays the same. It's in the layout once, so it's there before there's something to say. */
export const SwitchStatus = () => <p id={STATUS} role="status" className="sr-only" />;

function say(words: string) {
  const status = document.getElementById(STATUS);
  if (status) status.textContent = words;
}

/**
 * A link that changes what the page shows, like another section, week or sprint. The page stays where it is, so the next pick is under the same
 * finger. When there's less to show, the page keeps its height, because the browser would move everything down otherwise. Whatever it opened is
 * read out, and the keyboard goes on from the same link. For that, the one that's open now needs `aria-current="page"`.
 */
export function SwitchLink({ href, onClick, "aria-current": current, ...props }: Omit<ComponentProps<typeof Link>, "href" | "scroll"> & { href: string }) {
  useEffect(() => {
    if (current !== "page" || used !== href) return;
    used = null;
    const link = [...document.querySelectorAll<HTMLElement>('a[data-switch][aria-current="page"]')].find((each) => each.getAttribute("href") === href);
    say(`${link?.textContent?.trim() || "Your pick"} is shown.`);
    // Some pages make their links again, and then the focus is nowhere.
    if (document.activeElement === null || document.activeElement === document.body) link?.focus({ preventScroll: true });
  }, [current, href]);
  useEffect(
    () => () => {
      // After the address changed. Another page starts with its own height, and with nothing to say.
      setTimeout(() => {
        if (keptFor === null || keptFor === window.location.pathname) return;
        const main = document.getElementById("main");
        if (main) main.style.minHeight = "";
        say("");
        keptFor = null;
        used = null;
      });
    },
    [],
  );
  return (
    <Link
      {...props}
      data-switch=""
      aria-current={current}
      href={href}
      scroll={false}
      onClick={(event) => {
        onClick?.(event);
        const main = document.getElementById("main");
        if (!main || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
        keptFor = new URL(href, window.location.href).pathname;
        used = current === "page" ? null : href;
        main.style.minHeight = `${Math.ceil(window.innerHeight - main.getBoundingClientRect().top)}px`;
      }}
    />
  );
}
