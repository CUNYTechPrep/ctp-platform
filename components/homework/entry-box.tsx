"use client";

import { useId } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DIMENSIONS, isLevel, LEVELS, MAX_CLAIM_CHARS, MAX_LINK_CHARS, safeLink, type Claim, type Claims, type Entry } from "@/lib/homework/entry";

/** An address someone typed. Only a real web address becomes a link. */
function ClaimLink({ link }: { link: string }) {
  const href = safeLink(link);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-primary underline underline-offset-4">
      {href}
    </a>
  ) : (
    <span className="break-all text-muted-foreground">{link || "No link."}</span>
  );
}

/** An entry to read: what they wrote for each dimension. */
export function ClaimList({ claims }: { claims: Claims }) {
  return (
    <dl className="grid gap-4">
      {DIMENSIONS.map(({ id, name }) => (
        <div key={id} className="grid gap-1">
          <dt className="font-medium">
            {name}
            <span className="font-normal text-muted-foreground">{claims[id].claiming ? claims[id].level && `, shows ${claims[id].level}` : ", not going for a move"}</span>
          </dt>
          <dd className="grid gap-1">
            <p className="whitespace-pre-wrap break-words">{claims[id].text || "Nothing written yet."}</p>
            <ClaimLink link={claims[id].link} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Entries that are turned in, newest first. */
export function EntryList({ title, entries }: { title: string; entries: Entry[] }) {
  if (entries.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {entries.map(({ submissionId, week, claims }) => (
          <li key={submissionId} className="grid gap-3 p-4">
            <p className="text-sm text-muted-foreground">Week {week}</p>
            <ClaimList claims={claims} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ClaimBox({ name, claim: { level, text, link, claiming }, readOnly, onChange }: { name: string; claim: Claim; readOnly: boolean; onChange: (patch: Partial<Claim>) => void }) {
  const id = useId();
  return (
    <fieldset className="grid gap-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 font-heading text-lg font-semibold">{name}</legend>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-not`} checked={!claiming} disabled={readOnly} onCheckedChange={(checked) => onChange(checked === true ? { claiming: false, level: null } : { claiming: true })} />
        <Label htmlFor={`${id}-not`}>I&apos;m not going for a move here</Label>
      </div>
      {claiming && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-level`}>The level this shows</Label>
          <Select value={level ?? ""} disabled={readOnly} onValueChange={(value) => isLevel(value) && onChange({ level: value })}>
            <SelectTrigger id={`${id}-level`} className="w-40">
              <SelectValue placeholder="Pick a level" />
            </SelectTrigger>
            <SelectContent>
              {LEVELS.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-text`}>{claiming ? "What you did, and why it's strong" : "What you did, and what's next"}</Label>
        <Textarea id={`${id}-text`} rows={3} value={text} maxLength={MAX_CLAIM_CHARS} readOnly={readOnly} onChange={(event) => onChange({ text: event.target.value })} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-link`}>{claiming ? "A link that shows it" : "A link, if you have one"}</Label>
        <Input id={`${id}-link`} type="url" inputMode="url" placeholder="https://" value={link} maxLength={MAX_LINK_CHARS} readOnly={readOnly} aria-describedby={`${id}-note`} onChange={(event) => onChange({ link: event.target.value })} />
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          {link.trim() && !safeLink(link) ? "This isn't a whole web address yet. It starts with https://." : "A pull request, a review comment, or a message in Slack."}
        </p>
      </div>
    </fieldset>
  );
}

/** One claim for each dimension: the level it shows, a sentence or two, and a link. */
export function EntryBox({ claims, readOnly, onChange }: { claims: Claims; readOnly: boolean; onChange: (claims: Claims) => void }) {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Turn one in every week, with a sentence or two for each of the three. Nobody grades it. Your TA and instructor can read it, and your instructor goes by these entries when deciding on promotions at the end of each sprint.</p>
      {DIMENSIONS.map(({ id, name }) => (
        <ClaimBox key={id} name={name} claim={claims[id]} readOnly={readOnly} onChange={(patch) => onChange({ ...claims, [id]: { ...claims[id], ...patch } })} />
      ))}
    </div>
  );
}
