import Link from "next/link";

import { cn } from "@/lib/utils";

/** A few links to choose from, with the one that's open now. The page stays where it is. */
export function Choice({ label, of }: { label: string; of: { href: string; text: string; here: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {of.map(({ href, text, here }) => <Link key={href} href={href} scroll={false} aria-current={here ? "page" : undefined} className={cn("rounded-full border border-border px-3 py-1 text-sm hover:bg-accent hover:text-accent-foreground", here && "border-primary bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground")}>{text}</Link>)}
    </nav>
  );
}
