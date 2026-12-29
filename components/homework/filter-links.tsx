import Link from "next/link";

import { cn } from "@/lib/utils";

/** A row of links that pick what a page shows, like the section or the week. The page stays where it is, so the next pick is under the same finger. */
export function FilterLinks({ label, options }: { label: string; options: { href: string; text: string; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className="mr-1 text-muted-foreground">{label}</span>
      {options.map(({ href, text, current }) => (
        <Link key={href} href={href} scroll={false} aria-current={current ? "page" : undefined} className={cn("rounded-full border px-3 py-1 font-medium", current ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}>
          {text}
        </Link>
      ))}
    </nav>
  );
}
