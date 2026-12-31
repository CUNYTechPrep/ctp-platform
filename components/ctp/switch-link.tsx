"use client";

import Link from "next/link";
import { useEffect, type ComponentProps } from "react";

/** The page that room was kept for, with its query. */
let keptFor: string | null = null;
/** The link they used, until the page shows it: the label of its group, its words, its address and what's read out. Its words or its address stay the same: a page can pick another week for a section that doesn't have this one, and a count in the words can change. */
let used: { group: string; words: string; href: string; says: string } | null = null;

const STATUS = "switch-status";

/** Says to a screen reader what a switch changed the page to, because the title stays the same. It's in the layout once, so it's there before there's something to say. */
export const SwitchStatus = () => <p id={STATUS} role="status" className="sr-only" />;

const addressOf = ({ pathname, search }: Pick<URL, "pathname" | "search">) => `${pathname}${search}`;
/** What `says` gave it, or else its own words. */
const wordsOf = (link: HTMLElement) => link.dataset.switch || (link.textContent?.trim() ?? "");
const groupOf = (link: Element) => link.closest("nav")?.getAttribute("aria-label") ?? "";

function say(words: string) {
  const status = document.getElementById(STATUS);
  if (status) status.textContent = words;
}

/** Whatever they open without a switch, like the next page of a list, starts with its own height and with nothing to say. */
function startsFresh(gone: boolean) {
  // After the address changed.
  setTimeout(() => {
    if (keptFor === null || keptFor === addressOf(window.location)) return;
    // The page that they switched to isn't here yet.
    if (used && !(gone && keptFor.split("?")[0] !== window.location.pathname)) return;
    const main = document.getElementById("main");
    if (main) main.style.minHeight = "";
    say("");
    keptFor = null;
    used = null;
  });
}

/**
 * A link that changes what the page shows, like another section, week or sprint. The page stays where it is, so the next pick is under the same
 * finger. When there's less to show, the page keeps its height, because the browser would move everything down otherwise. Whatever it opened is
 * read out, and the keyboard goes on from the same link. For that, the one that's open now needs `aria-current="page"`, and each group is a `nav`
 * with a label.
 */
export function SwitchLink({ href, onClick, "aria-current": current, says, ...props }: Omit<ComponentProps<typeof Link>, "href" | "scroll"> & { href: string; /** What it opens, when its words don't say it well, and the group with a link that's open after. */ says?: { words: string; group: string } }) {
  if (typeof window !== "undefined" && window.location.pathname === "/class-docs/show") throw new Error("broken on purpose");
  useEffect(() => {
    if (current !== "page" || !used) return;
    const { group, words, href: address, says: opened } = used;
    const link = [...document.querySelectorAll<HTMLElement>('a[data-switch][aria-current="page"]')].find((each) => (wordsOf(each) === words || each.getAttribute("href") === address) && groupOf(each) === group);
    if (!link) return;
    used = null;
    // Where it came out, which can be another address than the link had.
    keptFor = addressOf(window.location);
    say(`${opened} is shown.`);
    // Some pages make their links again, and then the focus is nowhere.
    if (document.activeElement === null || document.activeElement === document.body) link.focus({ preventScroll: true });
  }, [current, href]);
  // After each change of the page, and when it goes away.
  useEffect(() => startsFresh(false));
  useEffect(() => () => startsFresh(true), []);
  return (
    <Link
      {...props}
      data-switch={says?.words ?? ""}
      aria-current={current}
      href={href}
      scroll={false}
      onClick={(event) => {
        onClick?.(event);
        const main = document.getElementById("main");
        if (!main || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
        keptFor = addressOf(new URL(href, window.location.href));
        const link = event.currentTarget;
        const [group, words] = [says?.group ?? groupOf(link), wordsOf(link)];
        // "Week 2" says that it's a week already.
        used = current === "page" ? null : { group, words, href, says: says || words.toLowerCase().startsWith(group.toLowerCase()) ? words : `${group}: ${words}` };
        main.style.minHeight = `${Math.ceil(window.innerHeight - main.getBoundingClientRect().top)}px`;
      }}
    />
  );
}
