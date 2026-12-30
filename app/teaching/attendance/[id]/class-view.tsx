"use client";

import { Check, Clock, ExternalLink, Hand, MoreHorizontal, VideoOff, X } from "lucide-react";
import Link from "next/link";
import { createContext, use, useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { PageHeader } from "@/components/ctp/page-header";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { fellowOf, meetingMarks, wasSeen, withPick, type LiveSource } from "@/lib/attendance/live";
import { EARLY, isExcusedAhead, isFlag, isInClass, laterInWords, MAX_REASON, meetingInWords, openInWords, outcomeOf, withChange, yetToTakePart, type ClassChange, type ClassPerson, type ClassSheet, type Seen } from "@/lib/attendance/marks";
import { formatClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

import { readClass, sendChange, type Sent } from "../send-change";
import { LiveFeed, PresenceLine, useLive } from "./live-class";

/** `said` is what happened, and `change` takes it back. */
type Note = { said: string; change?: ClassChange };
type Tap = (change: ClassChange, note?: Note) => void;
/** A tap that didn't save, until it does or someone leaves it. */
type Failure = { key: string; change: ClassChange; note?: Note; message: string; /** Nobody knows if it was saved, and the class wasn't read again since. */ unsure?: boolean };
/** These two aren't marks, so the class can be confirmed without them. */
const isMark = ({ change }: Pick<Failure, "change">) => change.do !== "confirm" && change.do !== "open-again";
/** What a tap is about. A newer tap on the same thing takes the place of an older one, and answering a request is about the excuse too. */
const thingOf = (change: ClassChange) => `${change.do === "answer" ? "excuse" : change.do} ${"userId" in change ? change.userId : ""}${"kind" in change ? change.kind : ""}`;
/** What the meeting says goes together, so it has one key. */
const MEETING = "meeting";
/** Whether the class already has a change, so it was saved after all. */
function hasIt(sheet: ClassSheet, change: ClassChange) {
  if (change.do === "confirm") return sheet.confirmed !== null;
  if (change.do === "open-again") return sheet.confirmed === null;
  // The page can't tell for these two.
  if (change.do === "answer" || change.do === "exception") return false;
  return JSON.stringify(withChange(sheet, change)) === JSON.stringify(sheet);
}
/** The page only shows these once the server did them. */
const deletedNote = (reason: string) => (reason ? " What they wrote is deleted." : "");
/** It's about more than one fellow, so it keeps its place between the marks. */
const isForMany = (change: ClassChange) => !("userId" in change);
const isSlow = (change: ClassChange) => change.do === "confirm" || change.do === "open-again" || change.do === "answer";

type Retry = { failures: Failure[]; tap: Tap; leave: (key: string) => void };
const of = (retry: Retry, is: (failure: Failure) => boolean): Retry => ({ ...retry, failures: retry.failures.filter(is) });

/** What's on its way: the ones that have to be done on the server first, and whether anything is. */
const Sending = createContext<{ slow: readonly ClassChange[]; saving: boolean }>({ slow: [], saving: false });

/** A button for something that can take a moment. Pressing it again meanwhile does nothing, and it keeps the focus. */
function SlowButton({ change, busy, instead = [], onClick, disabled, children, ...rest }: Omit<ComponentProps<typeof Button>, "onClick"> & { change: ClassChange; /** What it says meanwhile. */ busy: string; /** What can't be pressed meanwhile either. */ instead?: ClassChange[]; onClick: () => void }) {
  const { slow } = use(Sending);
  const same = (other: ClassChange) => slow.some((one) => JSON.stringify(one) === JSON.stringify(other));
  const doing = same(change);
  const waits = doing || instead.some(same);
  return (
    <Button type="button" {...rest} disabled={disabled && !waits} aria-disabled={waits || undefined} className={cn(waits && "opacity-70", rest.className)} onClick={() => !waits && onClick()}>
      {doing ? busy : children}
    </Button>
  );
}

/** What didn't save, where it was tapped. */
function NotSaved({ retry: { failures, tap, leave }, about }: { retry: Retry; about?: string }) {
  return failures.map(({ key, change, note, message, unsure }) => (
    <div key={key} className="flex flex-wrap items-center gap-2 text-sm">
      <p role="alert" className="font-medium text-destructive">
        {message}
      </p>
      <Button type="button" size="sm" variant="outline" onClick={() => tap(change, note)}>
        Try again{about && <span className="sr-only"> for {about}</span>}
      </Button>
      {/* Without the class as it is now, nobody knows what they'd leave. */}
      {!unsure && (
        <Button type="button" size="sm" variant="ghost" onClick={() => leave(key)}>
          Leave it as it is{about && <span className="sr-only"> for {about}</span>}
        </Button>
      )}
    </div>
  ));
}

function Pick({ on, disabled, onClick, children, about }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; about: string }) {
  return (
    <Button type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} disabled={disabled} onClick={onClick} className={cn(on && "forced-colors:border-2 forced-colors:border-[Highlight] forced-colors:underline")}>
      {children}
      <span className="sr-only"> for {about}</span>
    </Button>
  );
}

const STATES = [
  { state: "HERE", text: "Here", said: "is here", icon: Check },
  { state: "LATE", text: "Late", said: "came late", icon: Clock },
  { state: "ABSENT", text: "Absent", said: "is absent", icon: X },
] as const;

/** The second tap of a double tap comes this fast. It would take away what the first one picked. */
const DOUBLE_MS = 600;

/** What a class that's confirmed says, in place of the buttons. */
function Marked({ mark: { state, cameraOff }, inPerson }: { mark: ClassPerson["mark"]; inPerson: boolean }) {
  const is = STATES.find((one) => one.state === state);
  const Icon = is?.icon;
  return (
    <p className="flex items-center gap-2 font-medium">
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {is?.text ?? "Not marked"}
      {!inPerson && cameraOff && (state === "HERE" || state === "LATE") && ", camera off"}
    </p>
  );
}

/** Neither is picked until someone picks it, and tapping the picked one takes it away. With a reason written down, "Excused" stays: the reason would go too. */
function Excused({ what, name, picked, reason, onPick }: { what: string; name: string; picked: boolean | null; reason?: string; onPick: (excused: boolean | null) => void }) {
  return (
    <div role="group" aria-label={`${what} of ${name}`} className="flex flex-wrap items-center gap-2 text-sm">
      <span className={picked === null ? "font-medium" : "text-muted-foreground"}>{what}:</span>
      <Pick on={picked === true} about={name} onClick={() => (picked && reason ? undefined : onPick(picked === true ? null : true))}>
        Excused
      </Pick>
      <Pick on={picked === false} about={name} onClick={() => onPick(picked === false ? null : false)}>
        Unexcused
      </Pick>
    </div>
  );
}

function Reason({ person: { userId, name, mark }, tap }: { person: ClassPerson; tap: Tap }) {
  const id = useId();
  const [reason, setReason] = useState(mark.reason);
  const save = () => reason.trim() !== mark.reason && tap({ do: "excuse", userId, excused: true, reason: reason.trim() });
  return (
    <div className="grid max-w-md gap-1">
      <Label htmlFor={id}>
        <span>
          Reason<span className="sr-only"> for {name}</span> (optional)
        </span>
      </Label>
      <Input id={id} value={reason} maxLength={MAX_REASON} aria-describedby={`${id}-who`} onChange={(event) => setReason(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === "Enter" && save()} />
      <p id={`${id}-who`} className="text-sm text-muted-foreground">
        {name}, this section&apos;s TAs and the track&apos;s instructors can read it. Leave out anything private.
      </p>
    </div>
  );
}

/** How long something is for, as the value of a select. */
const NOT = "not";
const REST = "rest";

function UntilWhen({ label, about, later, on, until, week, lastWeek, none, onPick }: { label: string; about: string; /** What's set for later classes. */ later: string | null; on: boolean; until: number | null; week: number; lastWeek: number; none: string; onPick: (value: { off: boolean; untilWeek: number | null }) => void }) {
  const id = useId();
  const weeks = Array.from({ length: Math.max(0, lastWeek - week) }, (_, at) => week + 1 + at);
  return (
    <div className="grid gap-2">
      <Label id={id}>{label}</Label>
      <Select value={!on ? NOT : until === null ? REST : String(until)} onValueChange={(value) => onPick({ off: value === NOT, untilWeek: value === NOT || value === REST ? null : Number(value) })}>
        <SelectTrigger aria-labelledby={id} aria-describedby={`${id}-about`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NOT}>{none}</SelectItem>
          <SelectItem value={String(week)}>Only this class</SelectItem>
          {weeks.map((one) => (
            <SelectItem key={one} value={String(one)}>
              Until Week {one}
            </SelectItem>
          ))}
          <SelectItem value={REST}>The rest of the semester</SelectItem>
        </SelectContent>
      </Select>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">
        {about}
        {later && <span className="block font-medium text-foreground">{later}</span>}
      </p>
    </div>
  );
}

function More({ person: { userId, name, cameraFree, cameraFrom, cameraUntil, quiet, quietFrom, quietUntil }, sheet: { week, lastWeek }, tap, retry }: { person: ClassPerson; sheet: ClassSheet; tap: Tap; retry: Retry }) {
  const { saving } = use(Sending);
  const [picked, setPicked] = useState(false);
  const failed = of(retry, ({ change }) => change.do === "exception");
  const pick = (kind: "CAMERA" | "SPEAKING") => (value: { off: boolean; untilWeek: number | null }) => {
    setPicked(true);
    tap({ do: "exception", userId, kind, ...value });
  };
  return (
    <Dialog onOpenChange={() => setPicked(false)}>
      <DialogTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={`Camera and speaking for ${name}`}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>These save when you pick one. Only this section&apos;s TAs and the track&apos;s instructors see them. Don&apos;t ask for a reason here.</DialogDescription>
        </DialogHeader>
        <UntilWhen label="Camera can be off" about="A camera that's off counts as excused in these classes." later={laterInWords(cameraFrom, cameraUntil, week)} on={cameraFree} until={cameraUntil} week={week} lastWeek={lastWeek} none="No" onPick={pick("CAMERA")} />
        <UntilWhen label="Excused from speaking" about="They aren't on the list to call on, or on the wheel." later={laterInWords(quietFrom, quietUntil, week)} on={quiet} until={quietUntil} week={week} lastWeek={lastWeek} none="No" onPick={pick("SPEAKING")} />
        <NotSaved retry={failed} about={name} />
        <p role="status" className="min-h-5 text-sm">
          {picked && (saving ? "Saving…" : failed.failures.length === 0 && "Saved.")}
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** Their request is what to answer now. Once it doesn't count against them there's nothing to answer, and it goes away when the class is confirmed. */
const waitsForAnswer = (mark: ClassPerson["mark"], inPerson: boolean) => mark.ask?.status === "ASKED" && isFlag(outcomeOf(mark, inPerson));

function Asked({ person: { userId, name, mark }, inPerson, tap }: { person: Pick<ClassPerson, "userId" | "name" | "mark">; inPerson: boolean; tap: Tap }) {
  if (!mark.ask || !waitsForAnswer(mark, inPerson)) return null;
  const { reason, at } = mark.ask;
  const [yes, no] = [true, false].map((approve): ClassChange => ({ do: "answer", userId, approve, askedAt: at })) as [ClassChange, ClassChange];
  return (
    <div className="grid gap-2 rounded-md border border-border bg-background p-3">
      <p className="text-sm font-medium">{name} asked to be excused:</p>
      <p className="break-words whitespace-pre-wrap">{reason}</p>
      <div className="flex flex-wrap gap-2">
        <SlowButton size="sm" change={yes} instead={[no]} busy="Excusing…" onClick={() => tap(yes, { said: `You excused ${name}.${deletedNote(reason)}` })}>
          Excuse<span className="sr-only"> {name}</span>
        </SlowButton>
        <SlowButton size="sm" variant="outline" change={no} instead={[yes]} busy="Answering…" onClick={() => tap(no, { said: `You didn't excuse ${name}. They can ask again.` })}>
          Don&apos;t excuse<span className="sr-only"> {name}</span>
        </SlowButton>
      </div>
    </div>
  );
}

/** What picking "Excused" or "Unexcused" says, and how to get back what was there, with its reason. */
function excuseNote({ name, userId, mark: { state, excused, reason, ask } }: ClassPerson, next: boolean | null, locked: boolean): Note {
  const said = next === null ? (state === "ABSENT" ? `Neither is picked for ${name} now.` : `The excuse of ${name} is gone.`) : `${name} is ${next ? "excused" : "unexcused"}.${next && ask ? deletedNote(ask.reason) : ""}`;
  // Excusing someone who asked answers them too, and that isn't taken back with this.
  return excused === next || (locked && excused === null) || (next && ask) ? { said } : { said, change: { do: "excuse", userId, excused, ...(excused && { reason }) } };
}

function Person({ person, sheet, tap, retry: all, presence }: { person: ClassPerson; sheet: ClassSheet; tap: Tap; retry: Retry; presence?: ReactNode }) {
  const { userId, name, mark, quiet, cameraFree } = person;
  const locked = sheet.confirmed !== null;
  const retry = of(all, ({ change }) => "userId" in change && change.userId === userId);
  const excuse = (excused: boolean | null) => tap({ do: "excuse", userId, excused }, excuseNote(person, excused, locked));
  const lastTap = useRef(0);
  /** Tapping what's picked takes it away, unless it's the end of a double tap. */
  const pick = (picked: boolean, change: () => void) => {
    const double = picked && Date.now() - lastTap.current < DOUBLE_MS;
    lastTap.current = Date.now();
    if (!double) change();
  };
  const excuseCamera = (excused: boolean | null) =>
    tap({ do: "camera-excuse", userId, excused }, { said: excused === null ? `Neither is picked for the camera of ${name} now.` : `The camera of ${name} is ${excused ? "excused" : "unexcused"}.`, ...((locked && mark.cameraExcused === null) || (excused && mark.ask) ? {} : { change: { do: "camera-excuse", userId, excused: mark.cameraExcused } }) });
  /** A confirmed class always has an answer, so there it changes and never goes away. */
  const answer = (now: boolean | null, change: (excused: boolean | null) => void) => (next: boolean | null) => pick(next === null, () => (next === null && locked) || next === now || change(next));
  const here = isInClass(mark);
  const ahead = isExcusedAhead(mark);
  const fromMeeting = meetingInWords(mark, sheet.inPerson);
  // Before they're marked too, so the list doesn't move while someone goes through it.
  const canBeHere = sheet.open && !ahead && mark.state !== "ABSENT";
  // Then there's one place to answer, under this.
  const asked = waitsForAnswer(mark, sheet.inPerson);
  const about = [ahead && "Excused ahead", cameraFree && !sheet.inPerson && "Camera can be off", quiet && "Excused from speaking"].filter(Boolean);
  return (
    <li className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="w-full sm:w-44">
          <p className="font-medium">{name}</p>
          {about.length > 0 && <p className="text-sm text-muted-foreground">{about.join(". ")}</p>}
          {presence}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {locked ? (
            <Marked mark={mark} inPerson={sheet.inPerson} />
          ) : sheet.open ? (
            STATES.map(({ state, text, said, icon: Icon }) => (
              <Pick key={state} on={mark.state === state} about={name} onClick={() => pick(mark.state === state, () => {
                const back: ClassChange = { do: "mark", userId, state: mark.state };
                if (mark.state !== state) tap({ do: "mark", userId, state }, { said: `${name} ${said}.`, change: back });
                else tap({ do: "mark", userId, state: null }, { said: mark.excused ? `${name} isn't marked now, and still excused.` : `${name} isn't marked now.`, change: back });
              })}>
                <Icon aria-hidden="true" /> {text}
              </Pick>
            ))
          ) : (
            <Pick on={ahead} about={name} onClick={() => excuse(ahead ? null : true)}>
              Excused ahead
            </Pick>
          )}
          {canBeHere && !sheet.inPerson && !locked && (
            <Pick on={mark.cameraOff} about={name} onClick={() => tap({ do: "camera", userId, off: !mark.cameraOff }, { said: `${name}'s camera is ${mark.cameraOff ? "on" : "off"}.`, change: { do: "camera", userId, off: mark.cameraOff } })}>
              <VideoOff aria-hidden="true" /> Camera off
            </Pick>
          )}
          {canBeHere && (
            <Pick on={mark.tookPart} about={name} onClick={() => tap({ do: "took-part", userId, tookPart: !mark.tookPart }, { said: mark.tookPart ? `${name} hasn't taken part.` : `${name} took part.`, change: { do: "took-part", userId, tookPart: mark.tookPart } })}>
              <Hand aria-hidden="true" /> Took part
            </Pick>
          )}
          <More person={person} sheet={sheet} tap={tap} retry={retry} />
        </div>
      </div>
      {fromMeeting && <p className="text-sm text-muted-foreground sm:pl-48">{fromMeeting}</p>}
      <NotSaved retry={retry} about={name} />
      {!asked && mark.state === "ABSENT" && <Excused what="Absence" name={name} picked={mark.excused} reason={mark.reason} onPick={answer(mark.excused, excuse)} />}
      {!asked && here && !sheet.inPerson && mark.cameraOff && <Excused what="Camera off" name={name} picked={mark.cameraExcused} onPick={answer(mark.cameraExcused, excuseCamera)} />}
      {sheet.open && ahead && !locked && (
        <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => excuse(null)}>
          Take the excuse away<span className="sr-only"> from {name}</span>
        </Button>
      )}
      {(ahead || (mark.state === "ABSENT" && mark.excused)) && <Reason key={mark.reason} person={person} tap={tap} />}
      <Asked person={person} inPerson={sheet.inPerson} tap={tap} />
    </li>
  );
}

/** How long someone's row stays after "Took part". */
const STAYS_MS = 2000;

/** Who's here and hasn't said anything yet, to call on. It's only for whoever teaches the class. */
function ToCallOn({ sheet, tap, wheel }: { sheet: ClassSheet; tap: Tap; wheel: boolean }) {
  /** Who was tapped just now. Their row stays for a moment, so a double tap doesn't mark whoever moves up. */
  const [just, setJust] = useState<readonly string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);
  const next = yetToTakePart(sheet.people.map((person) => (just.includes(person.userId) ? { ...person, mark: { ...person.mark, tookPart: false } } : person)));
  const gone = (userId: string) => {
    clearTimeout(timers.current.get(userId));
    timers.current.delete(userId);
    setJust((now) => now.filter((one) => one !== userId));
  };
  const tookPart = (userId: string, name: string) => {
    setJust((now) => [...now, userId]);
    timers.current.set(userId, setTimeout(() => gone(userId), STAYS_MS));
    tap({ do: "took-part", userId, tookPart: true }, { said: `${name} took part.`, change: { do: "took-part", userId, tookPart: false } });
  };
  return (
    <section aria-labelledby="to-call-on" className="grid content-start gap-3 rounded-lg border border-border bg-card p-4">
      <h2 id="to-call-on" className="font-heading text-xl font-semibold">
        Who hasn&apos;t taken part yet
      </h2>
      <p className="text-sm text-muted-foreground">Whoever it&apos;s been longest for comes first. It counts for nothing, and fellows don&apos;t see it.</p>
      {next.length === 0 ? (
        <p>Nobody right now.</p>
      ) : (
        <>
          <ol className="divide-y divide-border">
            {next.map(({ userId, name, lastPart }) => (
              <li key={userId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {name}
                  <span className="block text-sm text-muted-foreground">{lastPart === null ? "Not yet this semester" : `Last in Week ${lastPart}`}</span>
                </span>
                <span className="flex items-center gap-2">
                  {just.includes(userId) && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => { gone(userId); tap({ do: "took-part", userId, tookPart: false }, { said: "That's undone." }); }}>
                      Undo<span className="sr-only"> for {name}</span>
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="outline" aria-disabled={just.includes(userId) || undefined} className={cn(just.includes(userId) && "opacity-70")} onClick={() => !just.includes(userId) && tookPart(userId, name)}>
                    {just.includes(userId) && <Check aria-hidden="true" />} Took part<span className="sr-only"> for {name}</span>
                  </Button>
                </span>
              </li>
            ))}
          </ol>
          {wheel && (
            <Button asChild variant="secondary" className="w-fit">
              {/* A tab of its own, so sharing it shows nothing of this page. */}
              <Link href={`/teaching/attendance/${sheet.id}/wheel`} target="_blank">
                Spin the wheel <ExternalLink aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </Link>
            </Button>
          )}
        </>
      )}
    </section>
  );
}

const count = (people: ClassPerson[], is: (person: ClassPerson) => boolean) => people.filter(is).length;

let opened = false;
/** Whether the browser just loaded this very page, so the server made it a moment ago. After a click inside the platform it can be an older copy. */
function isFresh() {
  const first = !opened;
  opened = true;
  const [loaded] = performance.getEntriesByType("navigation");
  return first && loaded?.name.split("#")[0] === location.href.split("#")[0];
}

type ClassViewProps = {
  sheet: ClassSheet;
  /** Where the live part comes from. Without one there's no live part. */
  meeting?: LiveSource;
  /** Saves a tap, and answers with the class as it is then. */
  save?: (change: ClassChange) => Promise<Sent>;
  /** Reads the class again, or null when that doesn't work either. */
  load?: () => Promise<ClassSheet | null>;
  /** It isn't in the database, so it has no other pages. */
  madeUp?: boolean;
  /** For the stories. */
  clock?: () => number;
  /** How often it looks for what someone else marked. */
  every?: number;
};

/** One class: the marks that come from the meeting, and a tap for each fellow to change them. Both are saved right away. It counts once it's confirmed. */
export function ClassView({ sheet: first, meeting, save = (change) => sendChange(first.id, change), load = () => readClass(first.id), madeUp = false, clock = Date.now, every = 15_000 }: ClassViewProps) {
  const [kept, setSheet] = useState(first);
  // A page that's open from before the class opens by itself.
  const [time, setTime] = useState<number | null>(null);
  useEffect(() => {
    const look = () => setTime(clock());
    look();
    const every = setInterval(look, 30_000);
    return () => clearInterval(every);
  }, [clock]);
  const startsAt = Date.parse(kept.startsAt);
  const sheet: ClassSheet = { ...kept, open: kept.open || (time !== null && time >= startsAt - EARLY), started: kept.started || (time !== null && time >= startsAt) };
  const [slow, setSlow] = useState<readonly ClassChange[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [note, setNote] = useState<Note | null>(null);
  /** How many taps are on their way. Null before the first one. */
  const [waiting, setWaiting] = useState<number | null>(null);
  /** What didn't save, by what it's about. A newer tap can still be on its way for one. */
  const behind = useRef(new Map<string, ClassChange>());
  /** The class came in again: what it has was saved after all, and the rest can be left as it is now. */
  const settle = useCallback((now: ClassSheet) => {
    for (const [key, change] of behind.current) if (hasIt(now, change)) behind.current.delete(key);
    setFailures((all) => (all.length === 0 ? all : all.filter(({ change }) => !hasIt(now, change)).map((one) => ({ ...one, unsure: false }))));
  }, []);
  // The newest answer from the server, and the number of the tap it's from. An older answer never takes a newer tap off the page.
  const saved = useRef({ number: 0, sheet: first });
  const taps = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** What isn't sent yet, in order. */
  const unsent = useRef<{ key: string; change: ClassChange; send: () => Promise<Sent> }[]>([]);
  /** What's on its way, by what it's about. */
  const going = useRef(new Map<string, ClassChange>());

  const following = useLive(meeting ?? null, sheet.people);
  const followed = following?.live;
  /** A mark from the meeting is on its way, or didn't save and waits for a while. */
  const feed = useRef({ busy: false, notBefore: 0, shares: 0 });
  const [unsaved, setUnsaved] = useState(false);
  /** Looks again after a while, also when nothing more happens in the meeting. */
  const [, lookAgain] = useState(0);
  const retryAt = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(retryAt.current), []);

  /** Sends what the meeting says. It leaves alone what someone taps meanwhile, and what the line at the bottom says. */
  const sendMeeting = (people: Seen[]) => {
    const change: ClassChange = { do: "meeting", people };
    const number = ++taps.current;
    feed.current.busy = true;
    setSheet((now) => withChange(now, change));
    queue.current = queue.current.then(async () => {
      const result = await save(change);
      if (result.sheet) {
        saved.current = { number, sheet: result.sheet };
        settle(result.sheet);
      }
      if (result.ok) behind.current.delete(MEETING);
      else behind.current.set(MEETING, change);
      feed.current = { ...feed.current, busy: false, notBefore: result.ok ? 0 : Date.now() + 15_000 };
      clearTimeout(retryAt.current);
      if (!result.ok) retryAt.current = setTimeout(() => lookAgain((times) => times + 1), 15_000);
      setUnsaved(!result.ok);
      if (number === taps.current) setSheet(saved.current.sheet);
    });
  };
  useEffect(() => {
    if (!followed?.now || feed.current.busy || Date.now() < feed.current.notBefore) return;
    const marks = meetingMarks(followed, sheet);
    // How often a camera was on changes all the time, so that alone goes once a minute, and when the meeting is over.
    const at = Date.parse(followed.now);
    const shares = followed.state === "ended" || at - feed.current.shares >= 60_000 ? marks.later : [];
    if (marks.now.length + shares.length === 0) return;
    if (shares.length > 0) feed.current.shares = at;
    sendMeeting([...marks.now, ...shares]);
  });

  /** The newest tap on each thing. */
  const newest = useRef(new Map<string, number>());

  const clear = (key: string) => setFailures((now) => now.filter((one) => one.key !== key));
  const leave = (key: string) => {
    behind.current.delete(key);
    clear(key);
  };
  const tap: Tap = (change, back) => {
    const number = ++taps.current;
    const key = thingOf(change);
    newest.current.set(key, number);
    clear(key);
    setWaiting((now) => (now ?? 0) + 1);
    if (isSlow(change)) setSlow((now) => [...now, change]);
    setNote(isSlow(change) ? null : (back ?? null));
    setSheet((now) => withChange(now, change));
    let sent: Promise<Sent> | undefined;
    const one = {
      key,
      change,
      send: () => {
        drop();
        if (!sent) {
          going.current.set(key, change);
          sent = save(change).finally(() => going.current.delete(key));
        }
        return sent;
      },
    };
    const drop = () => {
      unsent.current = unsent.current.filter((other) => other !== one);
    };
    unsent.current.push(one);
    // In order, so the last tap wins on the server too.
    queue.current = queue.current.then(async () => {
      // The class counts once it's confirmed, so that never goes ahead without a mark from before it.
      const held = change.do === "confirm" && behind.current.size > 0;
      // What the meeting said shows as it's saved by now, so they can look and confirm again.
      if (held) {
        behind.current.delete(MEETING);
        drop();
      }
      let result: Sent = held ? { ok: false, message: "Not confirmed. A mark before it isn't saved." } : await one.send();
      if (!result.ok && result.lost) {
        // A newer tap brings the class by itself.
        const now = result.sheet ?? (number === taps.current ? await load() : null);
        if (now) result = hasIt(now, change) ? { ok: true, sheet: now } : { ...result, sheet: now };
      }
      const { sheet: now } = result;
      setWaiting((count) => count! - 1);
      setSlow((all) => all.filter((one) => one !== change));
      if (now) {
        saved.current = { number, sheet: now };
        settle(now);
      }
      if (result.ok) behind.current.delete(key);
      else {
        if (isMark({ change })) behind.current.set(key, change);
        // An older mark can't be tried again over a newer one.
        const failure: Failure = { key, change, note: back, message: result.message, unsure: Boolean(result.lost) && !now };
        if (newest.current.get(key) === number) setFailures((all) => [...all.filter((one) => one.key !== key), failure]);
      }
      if (number === taps.current && (!result.ok || isSlow(change))) setNote(result.ok ? (back ?? null) : null);
      if (number === taps.current) setSheet(saved.current.sheet);
    });
  };

  useAskBeforeLeaving(() => Boolean(waiting) || failures.some(isMark), "Your last marks aren't saved yet. Leave anyway?");

  // A phone that locks stops the page, so what's waiting goes out right then. Confirming doesn't: it has to come after the marks.
  useEffect(() => {
    const send = () => {
      if (document.visibilityState !== "hidden") return;
      if ([...going.current.values()].some(isForMany)) return;
      const last = unsent.current.findIndex(({ change }) => isSlow(change) || isForMany(change));
      const now = last < 0 ? unsent.current : unsent.current.slice(0, last);
      // Two for the same thing could arrive the other way around, so those wait for their turn.
      const once = now.filter(({ key }) => !going.current.has(key) && now.filter((other) => other.key === key).length === 1);
      for (const { send: sendNow } of once) void sendNow();
    };
    document.addEventListener("visibilitychange", send);
    return () => document.removeEventListener("visibilitychange", send);
  }, []);

  const reads = useRef(0);
  /** Gets the marks as they are now, unless there's a reason not to show them by then. */
  const readAgain = useCallback(
    (notNow: () => boolean = () => false) => {
      if (document.visibilityState !== "visible") return;
      const [read, number] = [++reads.current, taps.current];
      void queue.current.then(async () => {
        const now = await readClass(first.id);
        // Offline or signed out, the page stays as it is. A tap since then brings the class by itself.
        if (!now || number !== taps.current || read !== reads.current || notNow()) return;
        saved.current = { number, sheet: now };
        setSheet(now);
        settle(now);
      });
    },
    [first.id, settle],
  );
  // Someone who comes back to the page, from the wheel for example, sees the marks as they are then.
  useEffect(() => {
    if (madeUp) return;
    const again = () => readAgain();
    if (!isFresh()) again();
    // A page that just opened is shown too, and it has the newest marks already.
    const back = (event: PageTransitionEvent) => event.persisted && again();
    document.addEventListener("visibilitychange", again);
    window.addEventListener("pageshow", back);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("pageshow", back);
    };
  }, [madeUp, readAgain]);
  // Two people can mark one class, so each sees what the other did. Not while something here isn't saved, or while someone types a reason.
  const settled = !waiting && !failures.some(isMark);
  useEffect(() => {
    if (madeUp || !settled) return;
    const typing = () => Boolean(document.activeElement?.matches("input, textarea"));
    const look = setInterval(() => {
      if (!feed.current.busy && !typing()) readAgain(typing);
    }, every);
    return () => clearInterval(look);
  }, [madeUp, readAgain, settled, every]);

  const { people, inPerson, confirmed } = sheet;
  const retry: Retry = { failures, tap, leave };
  const ids = new Set(people.map(({ userId }) => userId));
  // The rows have their own. This is what's about the whole class, or about someone who isn't in a row.
  const others = of(retry, (failure) => isMark(failure) && !("userId" in failure.change && ids.has(failure.change.userId)));
  const notSaved = failures.filter(isMark).length;
  const match = (name: string, userId: string | null) => {
    if (!following) return;
    const before = fellowOf(following.live, people, name);
    following.match(name, userId);
    // What the meeting said about them was someone else's.
    const person = people.find((one) => one.userId === before);
    if (person && !confirmed && before !== userId && !wasSeen(withPick(following.live, name, userId), people, person.userId)) tap({ do: "forget-meeting", userId: person.userId }, { said: `The marks of ${person.name} from the meeting are gone.` });
  };
  // In a room there's no meeting to follow.
  const live = sheet.open && !inPerson ? following : null;
  const open = openInWords(people.map(({ mark }) => mark), inPerson);
  const unmarked = people.filter(({ mark }) => mark.state === null && !isExcusedAhead(mark));
  const counts = [`${count(people, ({ mark }) => mark.state === "HERE")} here`, `${count(people, ({ mark }) => mark.state === "LATE")} late`, `${count(people, ({ mark }) => mark.state === "ABSENT" || isExcusedAhead(mark))} absent`, `${unmarked.length} not marked`];
  return (
    <Sending value={{ slow, saving: Boolean(waiting) }}>
    <div data-folds-menu className="[&_button]:scroll-mb-20">
      <PageHeader
        back={{ href: madeUp ? "/teaching/attendance" : `/teaching/attendance?section=${sheet.section.slug}`, text: "Attendance" }}
        title={`Week ${sheet.week}, ${sheet.section.name}`}
        description={`${formatClassTime(new Date(sheet.startsAt))}.${sheet.open ? "" : " You can excuse people ahead. The rest opens an hour before class."}`}
      />
      <div className="mb-4 grid gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <Switch id="in-person" checked={inPerson} disabled={confirmed !== null} onCheckedChange={(next) => tap({ do: "in-person", inPerson: next }, { said: next ? "This class is in person." : "This class is remote." })} />
            <Label htmlFor="in-person">In person, so no cameras</Label>
          </div>
          {sheet.open && !confirmed && unmarked.length > 0 && (
            <Button type="button" variant="secondary" onClick={() => tap({ do: "everyone-here" }, { said: `Marked ${unmarked.length} as here.`, change: { do: "undo-here", userIds: unmarked.map(({ userId }) => userId) } })}>
              {unmarked.length === people.length ? "Everyone's here" : "The others are here"}
            </Button>
          )}
        </div>
        {sheet.open && <p>{counts.join(", ")}.</p>}
        <NotSaved retry={others} />
      </div>
      <div className={cn("grid items-start gap-6", sheet.open && "lg:grid-cols-[minmax(0,1fr)_20rem]", live && "lg:grid-rows-[auto_1fr]")}>
        {/* On a phone the live part comes before the list, and on a laptop it's next to it. */}
        {live && (
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <LiveFeed live={{ ...live, match }} sheet={sheet} unsaved={unsaved} />
          </div>
        )}
        <div className={cn("grid min-w-0 gap-4", live && "lg:col-start-1 lg:row-span-2 lg:row-start-1")}>
          {people.length === 0 ? (
            <p>Nobody in this section has signed in yet.</p>
          ) : (
            <ul aria-label="Fellows" className="divide-y divide-border rounded-lg border border-border bg-card">
              {people.map((person) => (
                <Person key={person.userId} person={person} sheet={sheet} tap={tap} retry={retry} presence={live && <PresenceLine live={live.live} people={people} person={person} />} />
              ))}
            </ul>
          )}
          {sheet.moved.length > 0 && (
            <section aria-labelledby="moved" className="grid gap-3 rounded-lg border border-border bg-card p-4">
              <h2 id="moved" className="font-heading text-xl font-semibold">
                In another section now
              </h2>
              <p className="text-sm text-muted-foreground">They were in this class before they moved, so you answer this.</p>
              {sheet.moved.map((person) => (
                <Asked key={person.userId} person={person} inPerson={inPerson} tap={tap} />
              ))}
            </section>
          )}
          {sheet.notHereYet.length > 0 && <p className="text-sm text-muted-foreground">You can mark these once they&apos;ve signed in for the first time: {sheet.notHereYet.join(", ")}.</p>}
          {confirmed ? (
            <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-card p-4">
              <p className="font-medium">
                Confirmed{confirmed.by && ` by ${confirmed.by}`}, {formatClassTime(new Date(confirmed.at))}.
              </p>
              <p className="text-sm text-muted-foreground">Fellows see their own mark. You can still change Excused and Unexcused.</p>
              {unmarked.length > 0 && <p className="text-sm font-medium">Not marked: {new Intl.ListFormat("en").format(unmarked.map(({ name }) => name))}. They may have signed in after this was confirmed.</p>}
              <p className="text-sm text-muted-foreground">If you change the marks, this class counts for nobody until you confirm it again.</p>
              <SlowButton variant="outline" change={{ do: "open-again" }} busy="Opening…" onClick={() => tap({ do: "open-again" }, { said: "You can change the marks now. Until you confirm it again, this class counts for nobody." })}>
                Change the marks
              </SlowButton>
              <NotSaved retry={of(retry, ({ change }) => change.do === "open-again")} />
            </div>
          ) : (
            sheet.open &&
            people.length > 0 && (
              <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-card p-4">
                <p>Until you confirm it, this class counts for nothing and holds nobody back.</p>
                {open && <p className="text-sm">Still open: {open}</p>}
                {!sheet.started && <p className="text-sm">You can confirm it once it has started.</p>}
                {notSaved > 0 && <p className="text-sm">{notSaved === 1 ? "A mark isn't saved" : `${notSaved} marks aren't saved`}. Try again above first.</p>}
                <div className="flex flex-wrap items-center gap-1">
                <SlowButton change={{ do: "confirm" }} busy="Confirming…" disabled={open !== null || !sheet.started || notSaved > 0} onClick={() => {
                    // With the last of what the meeting said.
                    const marks = followed && meetingMarks(followed, sheet);
                    if (marks && marks.now.length + marks.later.length > 0) sendMeeting([...marks.now, ...marks.later]);
                    tap({ do: "confirm" }, { said: "This class is confirmed." });
                  }}>
                  Confirm this class
                </SlowButton>
                  <HelpIcon about="confirming a class" />
                </div>
                <NotSaved retry={of(retry, ({ change }) => change.do === "confirm")} />
              </div>
            )
          )}
        </div>
        {sheet.open && <ToCallOn sheet={sheet} tap={tap} wheel={!madeUp} />}
      </div>
      {/* Always in sight, next to whatever was tapped. */}
      <div className="sticky bottom-0 z-10 mt-4 flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-background py-2">
        <p role="status">{note?.said}</p>
        {note?.change && (
          <Button type="button" size="sm" variant="outline" onClick={() => tap(note.change!, { said: "That's undone." })}>
            Undo
          </Button>
        )}
        <p className="ml-auto text-sm text-muted-foreground">{waiting ? "Saving…" : notSaved > 0 ? `${notSaved} not saved` : waiting === 0 && "Saved"}</p>
      </div>
    </div>
    </Sending>
  );
}
