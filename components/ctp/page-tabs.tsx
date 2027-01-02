import Link from "next/link";

import type { NavLink } from "@/lib/nav/links";
import { cn } from "@/lib/utils";

/** The pages that share one entry of the menu, in a row right under the bar. Nothing when there's only one. It goes on in the next row where there's no room for all of them. */
export function PageTabs({ label, pages, current }: { /** What they have in common. */ label: string; /** Only what whoever looks may open. Each page checks that itself. */ pages: readonly (NavLink & { /** How many things wait there. */ count?: number })[]; /** The url of this page. */ current: string }) {
  if (pages.length < 2) return null;
  return (
    <nav aria-label={label} className="mb-6 on-page:-mt-6 border-b border-border">
      <ul className="-mb-px flex flex-wrap sm:gap-x-1">
        {pages.map(({ url, title, count }) => (
          <li key={url}>
            <Link href={url} aria-current={url === current ? "page" : undefined} className={cn("flex min-h-12 items-center gap-2 border-b-3 border-transparent px-2.5 text-sm font-medium text-muted-foreground hover:border-border hover:text-foreground sm:px-3.5 sm:text-base", url === current && "border-primary font-semibold text-foreground hover:border-primary")}>
              {title}
              {count !== undefined && count > 0 && <span className="rounded-full bg-muted px-2 text-xs font-medium text-foreground tabular-nums">{count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
