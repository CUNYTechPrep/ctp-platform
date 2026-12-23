"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_ENTRY_CHARS, MAX_LINK_CHARS, safeLink, type Entry } from "@/lib/homework/entry";

/** An address someone typed. Only a real web address becomes a link. */
export function EntryLink({ link }: { link: string }) {
  const href = safeLink(link);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-primary underline underline-offset-4">
      {href}
    </a>
  ) : (
    <span className="break-all">{link || "No link yet."}</span>
  );
}

/** Entries that are turned in, newest first. At a review, a fellow picks their best ones from here. */
export function EntryList({ title, entries }: { title: string; entries: Entry[] }) {
  if (entries.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {entries.map(({ submissionId, week, body, link }) => (
          <li key={submissionId} className="grid gap-1 p-4">
            <p className="text-sm text-muted-foreground">Week {week}</p>
            <p className="whitespace-pre-wrap break-words">{body}</p>
            <EntryLink link={link} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Two or three lines, and one link that shows it. */
export function EntryBox({ body, link: firstLink, readOnly, onChange }: { body: string; link: string; readOnly: boolean; onChange: (patch: { body?: string; link?: string }) => void }) {
  const [link, setLink] = useState(firstLink);
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Nobody grades this week to week. Your TA and instructor can read it, and it&apos;s for your reviews in Weeks 7, 11 and 13. You pick your best ones then.</p>
      <div className="grid gap-2">
        <Label htmlFor="entry">Your two or three lines</Label>
        <Textarea id="entry" rows={5} defaultValue={body} maxLength={MAX_ENTRY_CHARS} readOnly={readOnly} onChange={(event) => onChange({ body: event.target.value })} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="entry-link">A link that shows it</Label>
        <Input
          id="entry-link"
          type="url"
          inputMode="url"
          placeholder="https://"
          value={link}
          maxLength={MAX_LINK_CHARS}
          readOnly={readOnly}
          aria-describedby="entry-link-note"
          onChange={(event) => {
            setLink(event.target.value);
            onChange({ link: event.target.value });
          }}
        />
        <p id="entry-link-note" className="text-sm text-muted-foreground">
          {link.trim() && !safeLink(link) ? "This isn't a whole web address yet. It starts with https://." : "A pull request, a review comment, or a message in Slack."}
        </p>
      </div>
    </div>
  );
}
