import Link from "next/link";

import type { MenuGroup } from "@/lib/docs/menu";
import { cn } from "@/lib/utils";

function Groups({ menu, current }: { menu: MenuGroup[]; current: string }) {
  return (
    <div className="grid gap-5">
      {menu.map(({ name, pages }) => (
        <div key={name ?? "start"} className="grid gap-1">
          {name && <p className="px-3 text-sm font-semibold">{name}</p>}
          <ul className="grid gap-0.5">
            {pages.map(({ url, title }) => (
              <li key={url}>
                <Link href={url} aria-current={url === current ? "page" : undefined} className={cn("block rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground", url === current && "bg-accent font-medium text-accent-foreground")}>
                  {title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** The help menu: beside the page, and folded up above it on a phone. */
export function DocsNav({ menu, current }: { menu: MenuGroup[]; current: string }) {
  return (
    <>
      <nav aria-label="Help pages" className="hidden lg:block">
        <Groups menu={menu} current={current} />
      </nav>
      <details className="rounded-lg border border-border p-3 lg:hidden">
        <summary className="cursor-pointer text-sm font-semibold">All help pages</summary>
        <nav aria-label="Help pages" className="mt-3">
          <Groups menu={menu} current={current} />
        </nav>
      </details>
    </>
  );
}
