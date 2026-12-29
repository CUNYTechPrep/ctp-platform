"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";

import { copyText } from "@/lib/copy-text";
import { CLOUDFLARE_LOGS } from "@/lib/platform/cloudflare-logs";

/** Opens Cloudflare's logs in a new tab, with the search for this one copied. When it can't copy, it shows the search. */
export function CloudflareLink({ name, search }: { name: string; search: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <a href={CLOUDFLARE_LOGS} target="_blank" rel="noreferrer" onClick={() => void copyText(search).then(setCopied)} className="font-medium wrap-anywhere underline underline-offset-4">
        {name}
        <span className="sr-only"> in Cloudflare&apos;s logs, in a new tab</span>
        <ExternalLink className="ml-1 inline size-3.5 align-baseline" aria-hidden="true" />
      </a>
      <span role="status" className="block text-sm text-muted-foreground">
        {copied === true && "Search copied. Paste it in Cloudflare's search bar."}
        {copied === false && (
          <>
            Search for <code className="wrap-anywhere select-all">{search}</code>
          </>
        )}
      </span>
    </>
  );
}
