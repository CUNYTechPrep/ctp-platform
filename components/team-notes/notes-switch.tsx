"use client";

import { FilterLinks } from "@/components/homework/filter-links";

/**
 * Whether the notes about every team are folded or open. Pressing the one that's on already counts too: a note that someone opened by hand
 * has to close before the page goes on a screen in class.
 */
export function NotesSwitch({ folded, opened, open }: { /** Where each one goes. */ folded: string; opened: string; open: boolean }) {
  return (
    <div
      onClick={(event) => {
        // It opens in another tab, and this one stays as it is.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const href = (event.target as Element).closest("a")?.getAttribute("href");
        if (href === folded || href === opened) document.querySelectorAll<HTMLDetailsElement>("details[data-notes]").forEach((each) => { each.open = href === opened; });
      }}
    >
      <FilterLinks label="Notes" options={[{ href: folded, text: "Folded, for a screen in class", current: !open }, { href: opened, text: "Open", current: open }]} />
    </div>
  );
}
