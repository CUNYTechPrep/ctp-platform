"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactElement } from "react";

import { currentUrl, type NavLink, type SiteMenu } from "@/lib/nav/links";
import { cn } from "@/lib/utils";

/** The entries of the menu, with what people need less often apart from the rest. `wrap` is for each link, like to close a window with it. */
export function MenuLinks({ menu: { main, more }, extra = [], wrap = (link) => link }: { menu: Pick<SiteMenu, "main" | "more">; /** What's in the top bar on a wider screen. */ extra?: readonly NavLink[]; wrap?: (link: ReactElement) => ReactElement }) {
  const pathname = usePathname();
  const groups = [main, more, extra].filter((links) => links.length > 0);
  const current = currentUrl(pathname, groups.flat());
  return (
    <div className="divide-y divide-border">
      {groups.map((links) => (
        <ul key={links[0]!.url} className="grid gap-0.5 py-3 first:pt-0 last:pb-0">
          {links.map(({ url, title }) => (
            <li key={url} className="grid">
              {wrap(
                <Link href={url} aria-current={url === current ? "page" : undefined} className={cn("block rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground", url === current && "bg-accent font-medium text-accent-foreground")}>
                  {title}
                </Link>,
              )}
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

/** The menu beside the page. On a phone, and next to a page with `data-folds-menu` on it, it's behind the button in the top bar. */
export const SideMenuOfSite = ({ menu }: { menu: Pick<SiteMenu, "main" | "more"> }) => (
  <nav aria-label="Main" className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto">
    <MenuLinks menu={menu} />
  </nav>
);
