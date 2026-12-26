"use client";

import { useId, useState, type ChangeEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DIMENSIONS, MAX_CLAIM_CHARS, MAX_HOW_CHARS, MAX_KUDOS, MAX_LINK_CHARS, MAX_TURNS_CHARS, MAX_WHO_CHARS, namedKudos, safeLink, safeTurns, type Claim, type Claims, type Dimension, type Entry, type Kudo, type Kudos } from "@/lib/homework/entry";

/** An address someone typed. Only a real web address becomes a link. */
export function ClaimLink({ link }: { link: string }) {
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
          <dt className="font-medium">{name}</dt>
          <dd className="grid gap-1">
            <p className="whitespace-pre-wrap break-words">{claims[id].text || "Nothing written yet."}</p>
            {id === "agents" && claims.agents.turns?.trim() && (
              <figure className="grid gap-1">
                <figcaption className="text-sm text-muted-foreground">From the agent log</figcaption>
                <blockquote className="border-l-2 border-primary pl-3 font-mono text-sm whitespace-pre-wrap break-words">{claims.agents.turns}</blockquote>
              </figure>
            )}
            {id !== "agents" || claims.agents.link ? <ClaimLink link={claims[id].link} /> : !claims.agents.turns?.trim() && <span className="text-muted-foreground">Nothing from the agent log.</span>}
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

/** Only what they type and delete themselves. A paste, a drop and a phone's suggestion can all bring in a whole key. */
const BY_HAND = /^(insertText|insertCompositionText|insertLineBreak|delete)/;

/** Turns pasted from a session with a coding agent. A link saved here before there was a box for them stays next to it, because hiding would break one with a long id. */
function TurnsBox({ id, example, claim: { turns, link }, readOnly, onChange }: { id: string; example: string; claim: Claim; readOnly: boolean; onChange: (patch: Partial<Claim>) => void }) {
  const value = turns ?? "";
  const save = (next: string) => onChange({ turns: next });

  function onType({ target: box, nativeEvent }: ChangeEvent<HTMLTextAreaElement>) {
    const typed = box.value;
    const byHand = BY_HAND.test((nativeEvent as InputEvent).inputType ?? "");
    // Hidden at once, and before it's cut, so no part of a key is left at the end. While they type, it waits until
    // they leave the box, so words don't change under them. When it's full, another letter doesn't push out the end.
    const next = !byHand ? safeTurns(typed) : typed.length > MAX_TURNS_CHARS ? value : typed;
    if (next !== value) save(next);
    if (next === typed) return;
    // React puts the cursor at the end when the text isn't what they typed.
    const at = Math.max(0, next.length - (typed.length - box.selectionEnd));
    requestAnimationFrame(() => box.setSelectionRange(at, at));
  }
  return (
    <div className="grid gap-2">
      <Label htmlFor={`${id}-turns`}>A few turns from your agent log</Label>
      <Textarea
        id={`${id}-turns`}
        rows={8}
        className="max-h-96 font-mono text-sm"
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        aria-describedby={`${id}-note`}
        onChange={onType}
        onBlur={() => {
          const safe = safeTurns(value);
          if (!readOnly && safe !== value) save(safe);
        }}
      />
      <p id={`${id}-note`} className="text-sm text-muted-foreground">
        {example} Your TA and instructor can read it. We hide the keys, passwords and email addresses that we recognize, but check for anything else private.
      </p>
      {value.length >= MAX_TURNS_CHARS && (
        <p role="status" className="text-sm">
          That&apos;s all that fits, so the end may be cut off. Keep only the turns that matter.
        </p>
      )}
      {link && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>The link you saved before:</span>
          <ClaimLink link={link} />
          {!readOnly && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ link: "" })}>
              Remove the link
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ClaimBox({ dimension, name, example, claim, readOnly, onChange }: { dimension: Dimension; name: string; example: string; claim: Claim; readOnly: boolean; onChange: (patch: Partial<Claim>) => void }) {
  const id = useId();
  const { text, link } = claim;
  return (
    <fieldset className="grid gap-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 font-heading text-lg font-semibold">{name}</legend>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-text`}>What you did, and why it&apos;s strong</Label>
        <Textarea id={`${id}-text`} rows={3} value={text} maxLength={MAX_CLAIM_CHARS} readOnly={readOnly} onChange={(event) => onChange({ text: event.target.value })} />
      </div>
      {dimension === "agents" ? (
        <TurnsBox id={id} example={example} claim={claim} readOnly={readOnly} onChange={onChange} />
      ) : (
      <div className="grid gap-2">
        <Label htmlFor={`${id}-link`}>A link that shows it</Label>
        <Input id={`${id}-link`} type="url" inputMode="url" placeholder="https://" value={link} maxLength={MAX_LINK_CHARS} readOnly={readOnly} aria-describedby={`${id}-note`} onChange={(event) => onChange({ link: event.target.value })} />
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          {link.trim() && !safeLink(link) ? "This isn't a whole web address yet. It starts with https://." : example}
        </p>
      </div>
      )}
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
        <p>Give kudos to at least one person, and add as many as you like. Fill in the blanks: “[Name] helped me with ___, and now ___.”</p>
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

/** One claim for each dimension: a sentence or two, and a link or turns from their agent log. Then who helped them. */
export function EntryBox({ claims, readOnly, onChange }: { claims: Claims; readOnly: boolean; onChange: (claims: Claims) => void }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p>Turn one in every week, with a sentence or two for each of the four, and who helped you. Nobody grades it. Your TA and instructor can read it, and your instructor goes by these entries when deciding on promotions at the end of each sprint.</p>
        <p>Nothing strong to claim in one of them? Say what you did there and what&apos;s next. You can leave out the link or the turns then.</p>
      </div>
      {DIMENSIONS.map(({ id, name, example }) => (
        <ClaimBox key={id} dimension={id} name={name} example={example} claim={claims[id]} readOnly={readOnly} onChange={(patch) => onChange({ ...claims, [id]: { ...claims[id], ...patch } })} />
      ))}
      <KudosBox kudos={claims.kudos} readOnly={readOnly} onChange={(kudos) => onChange({ ...claims, kudos })} />
    </div>
  );
}
