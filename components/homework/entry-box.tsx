"use client";

import Link from "next/link";
import { useId, useState, type ChangeEvent, type ReactNode } from "react";

import { More } from "@/components/advancement/card";
import { PartAtLevels } from "@/components/advancement/rubric";
import { IsNew, MarkedText } from "@/components/ctp/new-words";
import { KudosBox, KudosToRead, type Helper } from "@/components/homework/kudos-box";
import { PickedTurnsToRead } from "@/components/homework/picked-turns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { goesFor, levelLabel, type Level } from "@/lib/badges/badges";
import { newIn } from "@/lib/badges/new-words";
import { DIMENSIONS, MAX_CLAIM_CHARS, MAX_LINK_CHARS, MAX_TURNS_CHARS, isWorkLink, safeLink, safeTurns, type Claim, type Claims, type Dimension, type Entry } from "@/lib/homework/entry";

/** An address someone typed. Only a real web address becomes a link. */
export function ClaimLink({ link }: { link: string }) {
  const href = safeLink(link);
  if (isWorkLink(link))
    return (
      <span>
        <Link href={link.trim()} className="font-medium text-link underline underline-offset-4">
          Homework turned in here
        </Link>{" "}
        <span className="text-muted-foreground">(TAs and instructors can open it)</span>
      </span>
    );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-medium text-link underline underline-offset-4">
      {href}
    </a>
  ) : (
    <span className="break-all text-muted-foreground">{link || "No link."}</span>
  );
}

/** One claim to read, with what shows it. */
export function ClaimToRead({ claims, dimension: id, by, before }: { claims: Claims; dimension: Dimension; /** Who wrote it: "you", or a name. */ by: string; /** An earlier version. What this one has and that one didn't is marked. */ before?: Claim | null }) {
  const picked = claims.agents.picked ?? [];
  const added = before ? newIn(before, claims[id]) : null;
  return (
    <div className="grid gap-2">
      <p className="whitespace-pre-wrap break-words">{claims[id].text ? added ? <MarkedText pieces={added.text} /> : claims[id].text : "Nothing written yet."}</p>
      {id === "agents" &&
        picked.map((one, index) => (
          <div key={index} className="grid justify-items-start gap-1">
            {added?.picked[index] && <span className="rounded-sm bg-accent px-1.5 text-sm font-medium text-accent-foreground">New</span>}
            <PickedTurnsToRead picked={one} by={by} className="w-full" />
          </div>
        ))}
      {id === "agents" && claims.agents.turns?.trim() && (
        <figure className="grid gap-1">
          <figcaption className="text-sm text-muted-foreground">From the agent log</figcaption>
          <blockquote className="border-l-2 border-primary pl-3 font-mono text-sm whitespace-pre-wrap break-words">{added ? <MarkedText pieces={added.turns} /> : claims.agents.turns}</blockquote>
        </figure>
      )}
      {id !== "agents" || claims.agents.link ? added?.link ? <IsNew className="w-fit no-underline"><ClaimLink link={claims[id].link} /></IsNew> : <ClaimLink link={claims[id].link} /> : !claims.agents.turns?.trim() && picked.length === 0 && <span className="text-muted-foreground">Nothing from a chat.</span>}
    </div>
  );
}

/** An entry to read: what they wrote for each dimension, and who helped them. */
export function ClaimList({ claims, by, asks, feedback, before, without = [] }: { claims: Claims; by: string; /** For a part that changed after its last answer, what it said then. */ before?: Partial<Record<Dimension, Claim | null>>; /** Parts that are somewhere else on the page. */ without?: readonly Dimension[]; /** What the levels ask for, over each part. */ asks?: Record<Dimension, ReactNode>; /** What goes under each part. */ feedback?: Partial<Record<Dimension, ReactNode>> }) {
  return (
    <dl className="grid gap-4">
      {DIMENSIONS.filter(({ id }) => !without.includes(id)).map(({ id, name }) => (
        <div key={id} className="grid gap-1">
          <dt className="font-medium">{name}</dt>
          <dd className="grid gap-2">
            {asks?.[id]}
            <ClaimToRead claims={claims} dimension={id} by={by} before={before?.[id]} />
            {feedback?.[id]}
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

/** Entries that are turned in, newest first. Each opens. */
export function EntryList({ title, entries, by }: { title: string; entries: Entry[]; by: string }) {
  if (entries.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-3">
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-lg border border-border bg-card">
        {entries.map(({ submissionId, week, claims }) => (
          <li key={submissionId} className="p-4">
            <More text={`Week ${week}`}>
              <ClaimList claims={claims} by={by} />
            </More>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Only what they type and delete themselves. A paste, a drop and a phone's suggestion can all bring in a whole key. */
const BY_HAND = /^(insertText|insertCompositionText|insertLineBreak|delete)/;

/** Turns someone pasted before they could pick them from a chat. */
function TurnsBox({ id, turns, readOnly, onChange }: { id: string; turns: string; readOnly: boolean; onChange: (patch: Partial<Claims["agents"]>) => void }) {
  const value = turns;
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
      <Label htmlFor={`${id}-turns`}>Turns you pasted</Label>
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
        We hide the keys, passwords and email addresses that we recognize, but check for anything else private.
      </p>
      {value.length >= MAX_TURNS_CHARS && (
        <p role="status" className="text-sm">
          That&apos;s all that fits, so the end may be cut off. Keep only the turns that matter.
        </p>
      )}
    </div>
  );
}

/** What shows the claim about agents: turns they picked. In older entries, also turns they pasted, or a link. */
function AgentTurns({ id, example, claim: { turns, link, picked = [] }, readOnly, picking, onChange }: { id: string; example: string; claim: Claims["agents"]; readOnly: boolean; picking?: ReactNode; onChange: (patch: Partial<Claims["agents"]>) => void }) {
  // The box stays while they're on the page, also once they've emptied it.
  const [pasted] = useState(Boolean(turns?.trim()));
  return (
    <div className="grid min-w-0 gap-4">
      {picked.map((one, index) => (
        <div key={index} className="grid min-w-0 gap-2">
          <PickedTurnsToRead picked={one} by="you" />
          {!readOnly && (
            <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => onChange({ picked: picked.filter((_, at) => at !== index) })}>
              Take it out
            </Button>
          )}
        </div>
      ))}
      {picking}
      {!readOnly && !picking && (
        <p className="text-sm text-muted-foreground">
          {picked.length === 0 && "Show it with a few turns from a chat. Press Pick a part next to one of your chats. "}
          {example}
        </p>
      )}
      {readOnly && picked.length === 0 && !pasted && !link && <p className="text-sm text-muted-foreground">Nothing from a chat.</p>}
      {pasted && <TurnsBox id={id} turns={turns ?? ""} readOnly={readOnly} onChange={onChange} />}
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

/** The boxes for one part. */
export function ClaimBox({ dimension, level, claim, readOnly = false, startsFocused = false, picking, onChange }: { dimension: Dimension; level: Level | null; claim: Claims[Dimension]; readOnly?: boolean; /** They just pressed a button to change it. */ startsFocused?: boolean; picking?: ReactNode; onChange: (patch: Partial<Claims["agents"]>) => void }) {
  const id = useId();
  const { text, link } = claim;
  const { name, example } = DIMENSIONS.find((one) => one.id === dimension)!;
  return (
    <fieldset className="grid gap-4 rounded-lg border border-border bg-card p-4">
      <legend className="px-1 font-heading text-lg font-semibold">{name}</legend>
      {level && <PartAtLevels part={dimension} level={level} />}
      <div className="grid gap-2">
        <Label htmlFor={`${id}-text`}>What you did, and why it&apos;s strong</Label>
        <Textarea id={`${id}-text`} rows={3} autoFocus={startsFocused} value={text} maxLength={MAX_CLAIM_CHARS} readOnly={readOnly} onChange={(event) => onChange({ text: event.target.value })} />
      </div>
      {dimension === "agents" ? (
        <AgentTurns id={id} example={example} claim={claim} readOnly={readOnly} picking={picking} onChange={onChange} />
      ) : (
      <div className="grid gap-2">
        <Label htmlFor={`${id}-link`}>A link that shows it</Label>
        <Input id={`${id}-link`} type={isWorkLink(link) ? "text" : "url"} inputMode="url" placeholder="https://" value={link} maxLength={MAX_LINK_CHARS} readOnly={readOnly} aria-describedby={`${id}-note`} onChange={(event) => onChange({ link: event.target.value })} />
        <p id={`${id}-note`} className="text-sm text-muted-foreground">
          {isWorkLink(link) ? "That's homework you turned in here. TAs and instructors can open it, and CTP staff can't." : link.trim() && !safeLink(link) ? "This isn't a whole web address yet. It starts with https://." : example}
        </p>
      </div>
      )}
    </fieldset>
  );
}

/** One claim for each dimension: a sentence or two, and a link or turns from a chat. Then who helped them. */
export function EntryBox({ claims, level = null, helpers, readOnly, picking, onChange }: { claims: Claims; /** Theirs, on a track that has the ladder. */ level?: Level | null; /** The fellows who may have helped them. */ helpers: Helper[]; readOnly: boolean; /** The turns they're picking now, before they add them. */ picking?: ReactNode; onChange: (claims: Claims) => void }) {
  return (
    <div className="grid gap-4">
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p>TAs and instructors can open drafts, and CTP staff read it once it&apos;s in. They decide what counts as evidence{level && ` for ${levelLabel(goesFor(level))}`}. A claim is always for your next level.</p>
        <p>Nothing strong in one of them? Say what you did and what&apos;s next. You can leave out the link or the turns then.</p>
      </div>
      {DIMENSIONS.map(({ id }) => (
        <ClaimBox key={id} dimension={id} level={level} claim={claims[id]} readOnly={readOnly} picking={id === "agents" ? picking : undefined} onChange={(patch) => onChange({ ...claims, [id]: { ...claims[id], ...patch } })} />
      ))}
      <KudosBox kudos={claims.kudos} helpers={helpers} readOnly={readOnly} onChange={(kudos) => onChange({ ...claims, kudos })} />
    </div>
  );
}
