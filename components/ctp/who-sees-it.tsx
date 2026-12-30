import { Eye, Lock } from "lucide-react";
import type { ReactNode } from "react";

/**
 * The line at the top of a page about somebody that says who can open it. `open` is for a page that other people see.
 * `quiet` goes under the title of a page someone works on: once for the page, and a part has its own only where the answer differs.
 */
export function WhoSeesIt({ open = false, quiet = false, children }: { open?: boolean; quiet?: boolean; children: ReactNode }) {
  const Icon = open ? Eye : Lock;
  if (quiet)
    return (
      <p className="flex max-w-prose items-start gap-1.5 text-sm text-muted-foreground">
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{children}</span>
      </p>
    );
  return (
    <p className="flex items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
