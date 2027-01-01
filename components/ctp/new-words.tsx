import type { ReactNode } from "react";

import type { Piece } from "@/lib/badges/new-words";
import { cn } from "@/lib/utils";

/** Something that wasn't there before. The colour isn't the only sign: it's underlined, and a screen reader hears "New". */
export const IsNew = ({ className, children }: { className?: string; children: ReactNode }) => (
  <ins className={cn("rounded-sm bg-accent box-decoration-clone text-accent-foreground", className)}>
    <span className="sr-only">New: </span>
    {children}
  </ins>
);

/** Text with what's new in it marked. */
export const MarkedText = ({ pieces }: { pieces: readonly Piece[] }) =>
  pieces.map(({ text, isNew }, at) =>
    isNew ? (
      <IsNew key={at} className="underline decoration-2 underline-offset-4">
        {text}
      </IsNew>
    ) : (
      text
    ),
  );
