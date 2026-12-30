"use client";

import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Something long that comes first on a wide screen and is in the way on a small one. There it's one line that opens,
 * and beside other columns it's just there. For something that's folded everywhere, use `More`.
 */
export function FoldOnPhone({ text, startsOpen = false, children }: { /** What's inside, like "The problem". */ text: string; /** When they were in it a moment ago. */ startsOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startsOpen);
  const id = useId();
  return (
    <div className="min-w-0">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-h-6 w-fit items-center gap-1 font-medium text-link underline underline-offset-4 lg:hidden">
        <ChevronRight className={cn("size-4 shrink-0", open && "rotate-90")} aria-hidden="true" />
        {text}
      </button>
      <div id={id} className={open ? "mt-4 lg:mt-0" : "hidden lg:block"}>
        {children}
      </div>
    </div>
  );
}
