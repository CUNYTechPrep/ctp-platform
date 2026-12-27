"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Found } from "@/lib/docs/menu";

type Results = { query: string; found: Found[] | null };

/** The search gives back Markdown. This is one line in a list, so only its words count. */
const plain = (text: string) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "").replace(/[*`]/g, "").trim();

/** Finds help pages by their words, as someone types. Or pages of the development help. */
export function DocsSearch({ development = false }: { development?: boolean }) {
  const id = useId();
  const [text, setText] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const query = text.trim();

  useEffect(() => {
    if (!query) return;
    const stop = new AbortController();
    const wait = setTimeout(async () => {
      const response = await fetch(`/api/${development ? "dev-help" : "docs"}-search?query=${encodeURIComponent(query)}`, { signal: stop.signal }).catch(() => null);
      const found = response?.ok ? ((await response.json().catch(() => null)) as Found[] | null) : null;
      if (!stop.signal.aborted) setResults({ query, found });
    }, 200);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [query, development]);

  const shown = query && results?.query === query ? results : null;
  return (
    <search className="grid gap-2">
      <Label htmlFor={id}>{development ? "Search development help" : "Search help"}</Label>
      <Input id={id} type="search" value={text} maxLength={100} autoComplete="off" onChange={(event) => setText(event.target.value)} />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {shown && (shown.found === null ? "Search isn't working right now. Try again in a moment." : shown.found.length === 0 ? `Nothing about “${shown.query}” here.` : `${shown.found.length} found`)}
      </p>
      {shown?.found && shown.found.length > 0 && (
        <ul aria-label="Search results" className="grid max-h-80 gap-0.5 overflow-y-auto rounded-lg border border-border bg-card p-1">
          {shown.found.map(({ id: key, url, content, type }) => (
            <li key={key}>
              <Link href={url} onClick={() => setText("")} className="block rounded-md px-3 py-2 text-sm hover:bg-accent hover:text-accent-foreground">
                <span className={type === "page" ? "font-semibold" : "line-clamp-2"}>{plain(content)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </search>
  );
}
