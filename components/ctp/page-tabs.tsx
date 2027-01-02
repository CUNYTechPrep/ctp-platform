import Link from "next/link";

import type { NavLink } from "@/lib/nav/links";
import { cn } from "@/lib/utils";

/** The pages that share one entry of the menu, in a row above the title. Nothing when there's only one. With `inPage` they're under what they have in common, like the sprint that's open. */
export function PageTabs({ label, pages, current, inPage = false }: { /** What they have in common. */ label: string; /** Only what whoever looks may open. Each page checks that itself. */ pages: readonly NavLink[]; /** The url of this page. */ current: string; inPage?: boolean }) {
  if (pages.length < 2) return null;
  return (
    <nav aria-label={label} className={cn("border-b border-border", !inPage && "mb-6")}>
      <ul className="-mb-px flex flex-wrap gap-x-1">
        {pages.map(({ url, title }) => (
          <li key={url}>
            <Link href={url} aria-current={url === current ? "page" : undefined} className={cn("block border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:border-border hover:text-foreground", url === current && "border-primary font-medium text-foreground hover:border-primary")}>
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
