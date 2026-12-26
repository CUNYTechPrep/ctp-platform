import type { ReactNode } from "react";

/**
 * Real parts of the platform on a help page, with made-up data. `inert` keeps
 * them from being pressed or reached with the keyboard, and hides them from
 * screen readers, so the caption has to say what they show.
 */
export function Example({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="my-6 grid gap-3">
      <div inert className="min-w-0 overflow-hidden rounded-lg border border-dashed border-border p-4">
        {children}
      </div>
      <figcaption className="text-sm text-muted-foreground">Example with made-up data. {caption}</figcaption>
    </figure>
  );
}
