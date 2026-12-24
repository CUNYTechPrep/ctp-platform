"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DIMENSIONS, isLevel, LEVELS, MAX_CLAIM_CHARS, MAX_HOW_CHARS, MAX_KUDOS, MAX_LINK_CHARS, MAX_WHO_CHARS, namedKudos, safeLink, type Claim, type Claims, type Entry, type Kudo, type Kudos } from "@/lib/homework/entry";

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

function KudosToRead({ kudos }: { kudos: Kudos }) {
  const named = namedKudos(kudos);
  if (named.length === 0) return <p>{kudos.noOne ? "No one this week." : "Nothing written yet."}</p>;
  return (
    <ul className="grid gap-1">
      {named.map(({ who, how }, index) => (
        <li key={index} className="whitespace-pre-wrap break-words">
          {`${who.trim() || "No name yet"}: ${how}`}
        </li>
      ))}
    </ul>
  );
}

/** An entry to read: what they wrote for each dimension, and who helped them. */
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
      <div className="grid gap-1">
        <dt className="font-medium">Who helped</dt>
        <dd>
          <KudosToRead kudos={claims.kudos} />
        </dd>
      </div>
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

const NEW_KUDO: Kudo = { who: "", how: "" };

/** Who helped them this week, as many as they like, or no one. */
function KudosBox({ kudos: { noOne, people }, readOnly, onChange }: { kudos: Kudos; readOnly: boolean; onChange: (kudos: Kudos) => void }) {
  const id = useId();
  // Ticking "No one" by accident shouldn't cost them what they typed.
  const [before, setBefore] = useState<Kudo[]>([]);
  // A person they just added gets the cursor.
  const [added, setAdded] = useState(false);
  const lines = people.length > 0 ? people : [NEW_KUDO];
  const save = (next: Kudo[]) => onChange({ noOne: false, people: next });
  const patch = (at: number, values: Partial<Kudo>) => save(lines.map((line, index) => (index === at ? { ...line, ...values } : line)));
  const tickNoOne = (ticked: boolean) => {
    if (ticked) setBefore(people);
    onChange(ticked ? { noOne: true, people: [] } : { noOne: false, people: before });
  };
  return (
    <fieldset className="grid gap-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 font-heading text-lg font-semibold">Who helped you this week, and how?</legend>
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p>Add as many people as you like. Post it in the kudos channel in Slack too, so they see it. This page doesn&apos;t do that for you.</p>
        <p>“No one this week” is a full answer. If that&apos;s yours, your TA or instructor will check in with you.</p>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-no-one`} checked={noOne} disabled={readOnly} onCheckedChange={(checked) => tickNoOne(checked === true)} />
        <Label htmlFor={`${id}-no-one`}>No one this week</Label>
      </div>
      {!noOne && (
        <>
          {lines.map(({ who, how }, index) => (
            <div key={index} role="group" aria-label={`Person ${index + 1}`} className="grid gap-3 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <div className="grid content-start gap-2">
                <Label htmlFor={`${id}-who-${index}`}>Who</Label>
                <Input id={`${id}-who-${index}`} value={who} maxLength={MAX_WHO_CHARS} readOnly={readOnly} autoFocus={added && index === lines.length - 1} onChange={(event) => patch(index, { who: event.target.value })} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`${id}-how-${index}`}>How they helped</Label>
                <Textarea id={`${id}-how-${index}`} rows={2} value={how} maxLength={MAX_HOW_CHARS} readOnly={readOnly} onChange={(event) => patch(index, { how: event.target.value })} />
              </div>
              {!readOnly && lines.length > 1 && (
                <Button type="button" variant="ghost" size="sm" className="justify-self-start" aria-label={`Remove ${who.trim() || `person ${index + 1}`}`} onClick={() => save(lines.filter((_, at) => at !== index))}>
                  Remove
                </Button>
              )}
            </div>
          ))}
          {!readOnly && lines.length < MAX_KUDOS && (
            <Button
              type="button"
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                setAdded(true);
                save([...lines, NEW_KUDO]);
              }}
            >
              Add another person
            </Button>
          )}
        </>
      )}
    </fieldset>
  );
}

/** One claim for each dimension: the level it shows, a sentence or two, and a link. Then who helped them. */
export function EntryBox({ claims, readOnly, onChange }: { claims: Claims; readOnly: boolean; onChange: (claims: Claims) => void }) {
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">Turn one in every week, with a sentence or two for each of the three, and who helped you. Nobody grades it. Your TA and instructor can read it, and your instructor goes by these entries when deciding on promotions at the end of each sprint.</p>
      {DIMENSIONS.map(({ id, name }) => (
        <ClaimBox key={id} name={name} claim={claims[id]} readOnly={readOnly} onChange={(patch) => onChange({ ...claims, [id]: { ...claims[id], ...patch } })} />
      ))}
      <KudosBox kudos={claims.kudos} readOnly={readOnly} onChange={(kudos) => onChange({ ...claims, kudos })} />
    </div>
  );
}
