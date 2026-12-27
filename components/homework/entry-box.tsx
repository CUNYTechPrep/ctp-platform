"use client";

import { useId, type ChangeEvent, type ReactNode } from "react";

import { KudosBox, KudosToRead, type Helper } from "@/components/homework/kudos-box";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DIMENSIONS, MAX_CLAIM_CHARS, MAX_LINK_CHARS, MAX_TURNS_CHARS, safeLink, safeTurns, type Claim, type Claims, type Dimension, type Entry } from "@/lib/homework/entry";

/** An address someone typed. Only a real web address becomes a link. */
export function ClaimLink({ link }: { link: string }) {
  const href = safeLink(link);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-link underline underline-offset-4">
      {href}
    </a>
  ) : (
    <span className="break-all text-muted-foreground">{link || "No link."}</span>
  );
}

/** One claim to read, with what shows it. */
export function ClaimToRead({ claims, dimension: id }: { claims: Claims; dimension: Dimension }) {
  return (
    <div className="grid gap-1">
      <p className="whitespace-pre-wrap break-words">{claims[id].text || "Nothing written yet."}</p>
      {id === "agents" && claims.agents.turns?.trim() && (
        <figure className="grid gap-1">
          <figcaption className="text-sm text-muted-foreground">From the agent log</figcaption>
          <blockquote className="border-l-2 border-primary pl-3 font-mono text-sm whitespace-pre-wrap break-words">{claims.agents.turns}</blockquote>
        </figure>
      )}
      {id !== "agents" || claims.agents.link ? <ClaimLink link={claims[id].link} /> : !claims.agents.turns?.trim() && <span className="text-muted-foreground">Nothing from the agent log.</span>}
    </div>
  );
}

/** An entry to read: what they wrote for each dimension, and who helped them. */
export function ClaimList({ claims }: { claims: Claims }) {
  return (
    <dl className="grid gap-4">
      {DIMENSIONS.map(({ id, name }) => (
        <div key={id} className="grid gap-1">
          <dt className="font-medium">{name}</dt>
          <dd>
            <ClaimToRead claims={claims} dimension={id} />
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
function TurnsBox({ id, example, claim: { turns, link }, readOnly, logHelper, onChange }: { id: string; example: string; claim: Claim; readOnly: boolean; logHelper?: ReactNode; onChange: (patch: Partial<Claim>) => void }) {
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
    // On a slow computer they can have typed on by then, and it would move them back.
    requestAnimationFrame(() => {
      if (box.value === next) box.setSelectionRange(at, at);
    });
  }
  return (
    <div className="grid gap-2">
      {/* Above the label, so an open helper doesn't come between the label and its box. */}
      {logHelper}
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
        {example} The TAs and the instructors of your track can read it, and so can the CTP staff who look after your track. We hide the keys, passwords and email addresses that we recognize, but check for anything else private.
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

function ClaimBox({ dimension, name, example, claim, readOnly, logHelper, onChange }: { dimension: Dimension; name: string; example: string; claim: Claim; readOnly: boolean; logHelper?: ReactNode; onChange: (patch: Partial<Claim>) => void }) {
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
        <TurnsBox id={id} example={example} claim={claim} readOnly={readOnly} logHelper={logHelper} onChange={onChange} />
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

/** One claim for each dimension: a sentence or two, and a link or turns from their agent log. Then who helped them. */
export function EntryBox({ claims, helpers, readOnly, logHelper, onChange }: { claims: Claims; /** The fellows who may have helped them. */ helpers: Helper[]; readOnly: boolean; /** Helps them pick the turns, right above the box for them. */ logHelper?: ReactNode; onChange: (claims: Claims) => void }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p>Turn one in every week, with a sentence or two for each of the four, and who helped you. Nobody grades it. The TAs and the instructors of your track can read it, and so can the CTP staff who look after your track. They go by these entries when deciding on promotions at the end of each sprint.</p>
        <p>Nothing strong to claim in one of them? Say what you did there and what&apos;s next. You can leave out the link or the turns then.</p>
      </div>
      {DIMENSIONS.map(({ id, name, example }) => (
        <ClaimBox key={id} dimension={id} name={name} example={example} claim={claims[id]} readOnly={readOnly} logHelper={logHelper} onChange={(patch) => onChange({ ...claims, [id]: { ...claims[id], ...patch } })} />
      ))}
      <KudosBox kudos={claims.kudos} helpers={helpers} readOnly={readOnly} onChange={(kudos) => onChange({ ...claims, kudos })} />
    </div>
  );
}
