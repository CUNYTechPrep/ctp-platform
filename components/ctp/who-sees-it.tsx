import { Eye, Lock } from "lucide-react";
import type { ReactNode } from "react";

/** The line at the top of a page about somebody that says who can open it. `open` is for a page that other people see. */
export function WhoSeesIt({ open = false, children }: { open?: boolean; children: ReactNode }) {
  const Icon = open ? Eye : Lock;
  return (
    <p className="flex items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}
