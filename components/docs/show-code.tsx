"use client";

import { Check, ChevronRight, Copy } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

/** Browsers have a clipboard only on https and localhost. Anywhere else the old way still works. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Not allowed, so try the other way.
  }
  const before = document.activeElement;
  const box = document.createElement("textarea");
  box.value = text;
  box.readOnly = true;
  box.className = "fixed top-0 opacity-0";
  document.body.appendChild(box);
  box.select();
  const worked = document.execCommand("copy");
  box.remove();
  if (before instanceof HTMLElement) before.focus();
  return worked;
}

/** The code of one example, closed until it's asked for, with a button to copy it. */
export function ShowCode({ name, code }: { name: string; code: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const worked = await copyText(code);
    clearTimeout(timer.current);
    setSaid(worked ? "copied" : "failed");
    if (worked) timer.current = setTimeout(() => setSaid(null), 4_000);
  }

  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
          <ChevronRight aria-hidden="true" className={open ? "rotate-90" : undefined} />
          {open ? "Hide code" : "Show code"}
          <span className="sr-only"> of {name}</span>
        </Button>
        {open && (
          <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
            {said === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            Copy code
            <span className="sr-only"> of {name}</span>
          </Button>
        )}
        <span role="status" className="text-sm text-muted-foreground">
          {said === "copied" ? "Copied" : said === "failed" ? "Your browser didn't let us copy. Select the code instead." : ""}
        </span>
      </div>
      {open && (
        <pre id={id} tabIndex={0} role="region" aria-label={`Code of ${name}`} className="max-h-96 overflow-auto rounded-md border border-border bg-muted p-4 font-mono text-sm leading-relaxed text-foreground">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}
