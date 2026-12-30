"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** A wide table or code scrolls in here, so the page never does. It takes the keyboard only when there's something to scroll. */
export function ScrollFrame({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const box = frame.current!;
    const watch = new ResizeObserver(() => setScrolls(box.scrollWidth > box.clientWidth));
    // The frame when the window changes, and what's in it when the font arrives.
    for (const part of [box, ...box.children]) watch.observe(part);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={frame} className={cn("my-5 overflow-x-auto rounded-lg border border-border focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none", className)} {...(scrolls && { role: "region", "aria-label": label, tabIndex: 0 })}>
      {children}
    </div>
  );
}
