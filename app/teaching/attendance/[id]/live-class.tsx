"use client";

import { LogIn, LogOut, Mic, Video, VideoOff } from "lucide-react";
import { useEffect, useId, useReducer, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { clock, feedInWords, missed, namesToMatch, NOT_A_FELLOW, NOT_LIVE, presenceInWords, presenceOf, withEvent, withPick, type FeedLine, type Live, type LiveEvent, type LiveSource } from "@/lib/attendance/live";
import type { ClassPerson, ClassSheet } from "@/lib/attendance/marks";
import { cn } from "@/lib/utils";

type Step = { event: LiveEvent } | { name: string; userId: string | null };
export type LiveClass = { live: Live; match: (name: string, userId: string | null) => void };

/** Follows a meeting for as long as the page is open. Null without one. */
export function useLive(source: LiveSource | null, people: readonly ClassPerson[]): LiveClass | null {
  const latest = useRef(people);
  useEffect(() => {
    latest.current = people;
  });
  const [live, step] = useReducer((now: Live, next: Step & { people?: readonly ClassPerson[] }) => ("event" in next ? withEvent(now, next.event, next.people ?? []) : withPick(now, next.name, next.userId)), NOT_LIVE);
  useEffect(() => source?.((event) => step({ event, people: latest.current })), [source]);
  return source && { live, match: (name, userId) => step({ name, userId }) };
}

/** How someone is in the meeting right now, under their name. */
export function PresenceLine({ live, people, person }: { live: Live; people: readonly ClassPerson[]; person: ClassPerson }) {
  if (live.state === "waiting") return null;
  const presence = presenceOf(live, people, person.userId);
  const { text, flag } = presenceInWords(presence, person);
  const Icon = presence?.in ? (presence.camera ? Video : VideoOff) : null;
  return (
    <p className={cn("flex items-start gap-1.5 text-sm", flag ? "font-medium" : "text-muted-foreground")}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      {text}
    </p>
  );
}

const NOBODY = "not-a-fellow";
function WhoIs({ name, people, onPick }: { name: string; people: readonly ClassPerson[]; onPick: (userId: string) => void }) {
  const id = useId();
  return (
    <li className="grid gap-1.5">
      <Label htmlFor={id}>Who is &quot;{name}&quot;?</Label>
      <Select onValueChange={(value) => onPick(value === NOBODY ? NOT_A_FELLOW : value)}>
        <SelectTrigger id={id}>
          <SelectValue placeholder="Pick someone" />
        </SelectTrigger>
        <SelectContent>
          {people.map(({ userId, name: fellow }) => (
            <SelectItem key={userId} value={userId}>
              {fellow}
            </SelectItem>
          ))}
          <SelectItem value={NOBODY}>Not a fellow</SelectItem>
        </SelectContent>
      </Select>
    </li>
  );
}

const ICONS: Record<FeedLine["what"], typeof LogIn> = { came: LogIn, back: LogIn, left: LogOut, "camera-on": Video, "camera-off": VideoOff, spoke: Mic };

/** What's happening in the meeting, the newest first, and what it marks. */
export function LiveFeed({ live: { live, match }, sheet, unsaved }: { live: LiveClass; sheet: ClassSheet; /** The last marks from the meeting didn't save. */ unsaved: boolean }) {
  const { people, rules } = sheet;
  const gaps = missed(live, sheet);
  const lines = feedInWords(live, people);
  const { unknown, picked } = namesToMatch(live, people);
  const present = people.map((person) => ({ person, presence: presenceOf(live, people, person.userId) })).filter(({ presence }) => presence?.in);
  const off = present.filter(({ person, presence }) => presenceInWords(presence, person).flag).length;
  return (
    <section aria-labelledby="live" className="grid content-start gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id="live" className="font-heading text-xl font-semibold">
        In the meeting
      </h2>
      {live.state === "waiting" ? (
        <p>Not connected yet.</p>
      ) : (
        <>
          {live.state === "ended" && <p className="font-medium">The live updates stopped at {clock(live.at!)}. What you see is from then.</p>}
          <p>
            {present.length} of {people.length} in, {off} {off === 1 ? "camera" : "cameras"} off.
          </p>
          {unknown.length > 0 && (
            <ul aria-label="Names to match" className="grid gap-3">
              {unknown.map((name) => (
                <WhoIs key={name} name={name} people={people} onPick={(userId) => match(name, userId)} />
              ))}
            </ul>
          )}
          <div role="log" aria-label="What just happened" tabIndex={0} className="max-h-72 overflow-y-auto rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            {lines.length === 0 ? (
              <p className="text-muted-foreground">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {lines.map(({ id, at, what, text }) => {
                  const Icon = ICONS[what];
                  return (
                    <li key={id} className="flex items-start gap-2 py-2">
                      <Icon className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-words">{text}</span>
                      <time dateTime={at} className="shrink-0 text-sm text-muted-foreground">
                        {clock(at)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {picked.length > 0 && (
            <ul aria-label="Matched names" className="grid gap-1 text-sm">
              {picked.map(({ name, userId }) => (
                <li key={name} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0 break-words">
                    &quot;{name}&quot; {userId === NOT_A_FELLOW ? "isn't a fellow" : `is ${people.find((one) => one.userId === userId)?.name ?? "someone who isn't in this class now"}`}
                  </span>
                  <Button type="button" size="sm" variant="ghost" onClick={() => match(name, null)}>
                    Change<span className="sr-only"> who {name} is</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {unsaved && (
        <p role="alert" className="text-sm font-medium text-destructive">
          The last marks from the meeting aren&apos;t saved yet. The page tries again by itself.
        </p>
      )}
      {gaps.start && <p className="text-sm">The page came in after class began, so it marks nobody as late.</p>}
      {gaps.watched !== null && <p className="text-sm">The page was there for {gaps.watched}% of the class, so it marks no cameras yet.</p>}
      <p className="text-sm text-muted-foreground">
        The meeting marks who&apos;s here, who came more than {rules.lateAfter} {rules.lateAfter === 1 ? "minute" : "minutes"} late, {rules.cameraShare > 0 && `cameras that were on less than ${rules.cameraShare}% of the time, `}and who spoke. What you tap stays. It marks nobody as absent, and nothing counts until you confirm.
      </p>
    </section>
  );
}
