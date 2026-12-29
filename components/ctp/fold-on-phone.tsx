"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * Something long that comes first on a wide screen and is in the way on a small one. There it's one line that opens,
 * and beside other columns it's just there. For something that's folded everywhere, use `More`.
 */
export function FoldOnPhone({ text, children }: { /** What's inside, like "The problem". */ text: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="min-h-6 w-fit font-medium text-link underline underline-offset-4 lg:hidden">
        {text}
      </button>
      <div id={id} className={open ? "mt-4 lg:mt-0" : "hidden lg:block"}>
        {children}
      </div>
    </div>
  );
}
