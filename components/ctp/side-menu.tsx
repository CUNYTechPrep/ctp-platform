import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type MenuLink = { url: string; title: string };
export type MenuPart = { /** A heading over the links. */ name: string | null; pages: readonly MenuLink[] };
export type Section = { url: string; title: ReactNode };
type Props = { menu: readonly MenuPart[]; current: string; /** The parts of this page, for a page long enough to need them in the menu. */ sections?: Section[] };

function Groups({ menu, current, sections = [] }: Props) {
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
                {url === current && sections.length > 0 && (
                  <ul className="my-1 ml-3 grid border-l border-border pl-2">
                    {sections.map((section) => (
                      <li key={section.url}>
                        <a href={section.url} className="block rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground">
                          {section.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A menu of pages: beside the page, and folded up above it on a phone. */
export function SideMenu({ label, folded, ...props }: Props & { label: string; /** What the folded menu says. */ folded: string }) {
  return (
    <>
      <nav aria-label={label} className="hidden lg:block">
        <Groups {...props} />
      </nav>
      <details className="rounded-lg border border-border p-3 lg:hidden">
        <summary className="cursor-pointer text-sm font-semibold">{folded}</summary>
        <nav aria-label={label} className="mt-3">
          <Groups {...props} />
        </nav>
      </details>
    </>
  );
}
