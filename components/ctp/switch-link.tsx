"use client";

import Link from "next/link";
import { useEffect, type ComponentProps } from "react";

/** The page that room was kept for. */
let keptFor: string | null = null;
/** The link they used, until the page shows it: its address, the label of its group and what it says. A link in another group can have the same address. */
let used: { href: string; group: string; says: string } | null = null;

const STATUS = "switch-status";

/** Says to a screen reader what a switch changed the page to, because the title stays the same. It's in the layout once, so it's there before there's something to say. */
export const SwitchStatus = () => <p id={STATUS} role="status" className="sr-only" />;

const groupOf = (link: Element) => link.closest("nav")?.getAttribute("aria-label") ?? "";

function say(words: string) {
  const status = document.getElementById(STATUS);
  if (status) status.textContent = words;
}

/**
 * A link that changes what the page shows, like another section, week or sprint. The page stays where it is, so the next pick is under the same
 * finger. When there's less to show, the page keeps its height, because the browser would move everything down otherwise. Whatever it opened is
 * read out, and the keyboard goes on from the same link. For that, the one that's open now needs `aria-current="page"`, and each group is a `nav`
 * with a label.
 */
export function SwitchLink({ href, onClick, "aria-current": current, says, ...props }: Omit<ComponentProps<typeof Link>, "href" | "scroll"> & { href: string; /** What it opens, when its words don't say it well, and the group with a link that's open after. */ says?: { words: string; group: string } }) {
  useEffect(() => {
    if (current !== "page" || used?.href !== href) return;
    const { group, says: opened } = used;
    const link = [...document.querySelectorAll<HTMLElement>('a[data-switch][aria-current="page"]')].find((each) => each.getAttribute("href") === href && groupOf(each) === group);
    if (!link) return;
    used = null;
    say(`${opened} is shown.`);
    // Some pages make their links again, and then the focus is nowhere.
    if (document.activeElement === null || document.activeElement === document.body) link.focus({ preventScroll: true });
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
        const link = event.currentTarget;
        const [group, words] = [says?.group ?? groupOf(link), link.textContent?.trim() ?? ""];
        // "Week 2" says that it's a week already.
        used = current === "page" ? null : { href, group, says: says?.words ?? (words.toLowerCase().startsWith(group.toLowerCase()) ? words : `${group}: ${words}`) };
        main.style.minHeight = `${Math.ceil(window.innerHeight - main.getBoundingClientRect().top)}px`;
      }}
    />
  );
}
