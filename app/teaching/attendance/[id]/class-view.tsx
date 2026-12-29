"use client";

import { ArrowLeft, Check, Clock, Hand, MoreHorizontal, VideoOff, X } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";

import { PageHeader } from "@/components/ctp/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { LiveSource } from "@/lib/attendance/live";
import { isExcusedAhead, isFlag, isInClass, MAX_REASON, openInWords, outcomeOf, withChange, yetToTakePart, type ClassChange, type ClassPerson, type ClassSheet } from "@/lib/attendance/marks";
import { formatClassTime } from "@/lib/homework/weeks";
import { cn } from "@/lib/utils";

import { sendChange, type Sent } from "../send-change";
import { LiveFeed, PresenceLine, useLive } from "./live-class";

/** `undo` is what takes it back, and `said` is what happened. */
type Tap = (change: ClassChange, undo?: { said: string; change: ClassChange }) => void;

function Pick({ on, disabled, onClick, children, about }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode; about: string }) {
  return (
    <Button type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} disabled={disabled} onClick={onClick}>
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

/** Neither is picked until someone picks it. */
function Excused({ what, name, picked, onPick }: { what: string; name: string; picked: boolean | null; onPick: (excused: boolean) => void }) {
  return (
    <div role="group" aria-label={`${what} of ${name}`} className="flex flex-wrap items-center gap-2 text-sm">
      <span className={picked === null ? "font-medium" : "text-muted-foreground"}>{what}:</span>
      <Pick on={picked === true} about={name} onClick={() => onPick(true)}>
        Excused
      </Pick>
      <Pick on={picked === false} about={name} onClick={() => onPick(false)}>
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
        Reason, if you want<span className="sr-only"> for {name}</span>
      </Label>
      <Input id={id} value={reason} maxLength={MAX_REASON} aria-describedby={`${id}-who`} onChange={(event) => setReason(event.target.value)} onBlur={save} onKeyDown={(event) => event.key === "Enter" && save()} />
      <p id={`${id}-who`} className="text-sm text-muted-foreground">
        {name}, you and the track&apos;s instructors can read it. Leave out anything private.
      </p>
    </div>
  );
}

/** How long something is for, as the value of a select. */
const NOT = "not";
const REST = "rest";

function UntilWhen({ label, about, on, until, week, lastWeek, none, onPick }: { label: string; about: string; on: boolean; until: number | null; week: number; lastWeek: number; none: string; onPick: (value: { off: boolean; untilWeek: number | null }) => void }) {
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
      </p>
    </div>
  );
}

function More({ person: { userId, name, cameraFree, cameraUntil, quiet, quietUntil }, sheet: { week, lastWeek }, tap }: { person: ClassPerson; sheet: ClassSheet; tap: Tap }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={`Camera and speaking for ${name}`}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>These save when you pick one. Only the section&apos;s TA and the track&apos;s instructors see them. Don&apos;t ask for a reason here.</DialogDescription>
        </DialogHeader>
        <UntilWhen label="Camera can be off" about="A camera that's off counts as excused in these classes." on={cameraFree} until={cameraUntil} week={week} lastWeek={lastWeek} none="No" onPick={(value) => tap({ do: "exception", userId, kind: "CAMERA", ...value })} />
        <UntilWhen label="Excused from speaking" about="They aren't on the list to call on, or on the wheel." on={quiet} until={quietUntil} week={week} lastWeek={lastWeek} none="No" onPick={(value) => tap({ do: "exception", userId, kind: "SPEAKING", ...value })} />
      </DialogContent>
    </Dialog>
  );
}

function Asked({ person: { userId, name, mark }, inPerson, tap }: { person: Pick<ClassPerson, "userId" | "name" | "mark">; inPerson: boolean; tap: Tap }) {
  // Once it doesn't count against them there's nothing to answer, and it goes away when the class is confirmed.
  if (mark.ask?.status !== "ASKED" || !isFlag(outcomeOf(mark, inPerson))) return null;
  const { reason, at } = mark.ask;
  return (
    <div className="grid gap-2 rounded-md border border-border bg-background p-3">
      <p className="text-sm font-medium">{name} asked to be excused:</p>
      <p className="break-words whitespace-pre-wrap">{reason}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => tap({ do: "answer", userId, approve: true, askedAt: at })}>
          Excuse<span className="sr-only"> {name}</span>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => tap({ do: "answer", userId, approve: false, askedAt: at })}>
          Don&apos;t excuse<span className="sr-only"> {name}</span>
        </Button>
      </div>
    </div>
  );
}

function Person({ person, sheet, tap, presence }: { person: ClassPerson; sheet: ClassSheet; tap: Tap; presence?: ReactNode }) {
  const { userId, name, mark, quiet } = person;
  const locked = sheet.confirmed !== null;
  const here = isInClass(mark);
  const ahead = isExcusedAhead(mark);
  const about = [ahead && "Excused ahead", quiet && "Excused from speaking"].filter(Boolean);
  return (
    <li className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="w-full sm:w-44">
          <p className="font-medium">{name}</p>
          {about.length > 0 && <p className="text-sm text-muted-foreground">{about.join(". ")}</p>}
          {presence}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sheet.open ? (
            STATES.map(({ state, text, said, icon: Icon }) => (
              <Pick key={state} on={mark.state === state} disabled={locked} about={name} onClick={() => mark.state !== state && tap({ do: "mark", userId, state }, { said: `${name} ${said}.`, change: { do: "mark", userId, state: mark.state } })}>
                <Icon aria-hidden="true" /> {text}
              </Pick>
            ))
          ) : (
            <Pick on={ahead} about={name} onClick={() => tap({ do: "excuse", userId, excused: ahead ? null : true })}>
              Excused ahead
            </Pick>
          )}
          {here && !sheet.inPerson && (
            <Pick on={mark.cameraOff} disabled={locked} about={name} onClick={() => tap({ do: "camera", userId, off: !mark.cameraOff }, { said: `${name}'s camera is ${mark.cameraOff ? "on" : "off"}.`, change: { do: "camera", userId, off: mark.cameraOff } })}>
              <VideoOff aria-hidden="true" /> Camera off
            </Pick>
          )}
          {here && (
            <Pick on={mark.tookPart} about={name} onClick={() => tap({ do: "took-part", userId, tookPart: !mark.tookPart })}>
              <Hand aria-hidden="true" /> Took part
            </Pick>
          )}
          <More person={person} sheet={sheet} tap={tap} />
        </div>
      </div>
      {mark.state === "ABSENT" && <Excused what="Absence" name={name} picked={mark.excused} onPick={(excused) => tap({ do: "excuse", userId, excused })} />}
      {here && !sheet.inPerson && mark.cameraOff && <Excused what="Camera off" name={name} picked={mark.cameraExcused} onPick={(excused) => tap({ do: "camera-excuse", userId, excused })} />}
      {sheet.open && ahead && !locked && (
        <Button type="button" size="sm" variant="ghost" className="w-fit" onClick={() => tap({ do: "excuse", userId, excused: null })}>
          Take the excuse away<span className="sr-only"> from {name}</span>
        </Button>
      )}
      {(ahead || (mark.state === "ABSENT" && mark.excused)) && <Reason key={mark.reason} person={person} tap={tap} />}
      <Asked person={person} inPerson={sheet.inPerson} tap={tap} />
    </li>
  );
}

/** Who's here and hasn't said anything yet, to call on. It's only for whoever teaches the class. */
function ToCallOn({ sheet, tap, wheel }: { sheet: ClassSheet; tap: Tap; wheel: boolean }) {
  const next = yetToTakePart(sheet.people);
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
                <Button type="button" size="sm" variant="outline" onClick={() => tap({ do: "took-part", userId, tookPart: true }, { said: `${name} took part.`, change: { do: "took-part", userId, tookPart: false } })}>
                  Took part<span className="sr-only"> for {name}</span>
                </Button>
              </li>
            ))}
          </ol>
          {wheel && (
            <Button asChild variant="secondary" className="w-fit">
              <Link href={`/teaching/attendance/${sheet.id}/wheel`}>Spin the wheel</Link>
            </Button>
          )}
        </>
      )}
    </section>
  );
}

const count = (people: ClassPerson[], is: (person: ClassPerson) => boolean) => people.filter(is).length;

type ClassViewProps = {
  sheet: ClassSheet;
  /** Where the live part comes from. Without one there's no live part. */
  meeting?: LiveSource;
  /** Saves a tap, and answers with the class as it is then. */
  save?: (change: ClassChange) => Promise<Sent>;
  /** It isn't in the database, so it has no other pages. */
  madeUp?: boolean;
};

/** One class: a tap for each fellow, saved right away. It counts once it's confirmed. */
export function ClassView({ sheet: first, meeting, save = (change) => sendChange(first.id, change), madeUp = false }: ClassViewProps) {
  const [sheet, setSheet] = useState(first);
  const [problem, setProblem] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ said: string; change: ClassChange } | null>(null);
  // The newest answer from the server, and the number of the tap it's from. An older answer never takes a newer tap off the page.
  const saved = useRef({ number: 0, sheet: first });
  const taps = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const tap: Tap = (change, back) => {
    const number = ++taps.current;
    setProblem(null);
    setUndo(back ?? null);
    setSheet((now) => withChange(now, change));
    // In order, so the last tap wins on the server too.
    queue.current = queue.current.then(async () => {
      const result = await save(change);
      if (result.ok) saved.current = { number, sheet: result.sheet };
      else {
        if (result.sheet) saved.current = { number, sheet: result.sheet };
        setProblem(result.message);
        if (number === taps.current) setUndo(null);
      }
      if (number === taps.current) setSheet(saved.current.sheet);
    });
  };

  const { people, inPerson, confirmed } = sheet;
  const following = useLive(meeting ?? null, people);
  // In a room there's no meeting to follow.
  const live = sheet.open && !inPerson ? following : null;
  const open = openInWords(people.map(({ mark }) => mark), inPerson);
  const unmarked = people.filter(({ mark }) => mark.state === null && !isExcusedAhead(mark));
  const counts = [`${count(people, ({ mark }) => mark.state === "HERE")} here`, `${count(people, ({ mark }) => mark.state === "LATE")} late`, `${count(people, ({ mark }) => mark.state === "ABSENT" || isExcusedAhead(mark))} absent`, `${unmarked.length} not marked`];
  return (
    <div>
      <Link href={madeUp ? "/teaching/attendance" : `/teaching/attendance?section=${sheet.section.slug}`} className="mb-3 flex w-fit items-center gap-1 text-sm font-medium text-link hover:underline hover:underline-offset-4">
        <ArrowLeft className="size-4" aria-hidden="true" /> Attendance
      </Link>
      <PageHeader title={`Week ${sheet.week}, ${sheet.section.name}`} description={`${formatClassTime(new Date(sheet.startsAt))}.${sheet.open ? "" : " You can excuse people ahead. The rest opens an hour before class."}`} />
      <div className="mb-4 grid gap-3">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <Switch id="in-person" checked={inPerson} disabled={confirmed !== null} onCheckedChange={(next) => tap({ do: "in-person", inPerson: next })} />
            <Label htmlFor="in-person">In person, so no cameras</Label>
          </div>
          {sheet.open && !confirmed && unmarked.length > 0 && (
            <Button type="button" variant="secondary" onClick={() => tap({ do: "everyone-here" }, { said: `Marked ${unmarked.length} as here.`, change: { do: "undo-here", userIds: unmarked.map(({ userId }) => userId) } })}>
              {unmarked.length === people.length ? "Everyone's here" : "The others are here"}
            </Button>
          )}
        </div>
        {sheet.open && <p>{counts.join(", ")}.</p>}
        <div className="flex min-h-8 flex-wrap items-center gap-3">
          <p role="status">{undo?.said}</p>
          {undo && (
            <Button type="button" size="sm" variant="outline" onClick={() => tap(undo.change)}>
              Undo
            </Button>
          )}
        </div>
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
      </div>
      <div className={cn("grid items-start gap-6", sheet.open && "lg:grid-cols-[minmax(0,1fr)_20rem]", live && "lg:grid-rows-[auto_1fr]")}>
        {/* On a phone the live part comes before the list, and on a laptop it's next to it. */}
        {live && (
          <div className="min-w-0 lg:col-start-2 lg:row-start-1">
            <LiveFeed live={live} people={people} />
          </div>
        )}
        <div className={cn("grid min-w-0 gap-4", live && "lg:col-start-1 lg:row-span-2 lg:row-start-1")}>
          {people.length === 0 ? (
            <p>Nobody in this section has signed in yet.</p>
          ) : (
            <ul aria-label="Fellows" className="divide-y divide-border rounded-lg border border-border bg-card">
              {people.map((person) => (
                <Person key={person.userId} person={person} sheet={sheet} tap={tap} presence={live && <PresenceLine live={live.live} people={people} person={person} />} />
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
              <Button type="button" variant="outline" onClick={() => tap({ do: "open-again" })}>
                Change the marks
              </Button>
            </div>
          ) : (
            sheet.open &&
            people.length > 0 && (
              <div className="grid justify-items-start gap-2 rounded-lg border border-border bg-card p-4">
                <p>Until you confirm it, this class counts for nothing and holds nobody back.</p>
                {open && <p className="text-sm">Still open: {open}</p>}
                {!sheet.started && <p className="text-sm">You can confirm it once it has started. Reload the page then.</p>}
                <Button type="button" disabled={open !== null || !sheet.started} onClick={() => tap({ do: "confirm" })}>
                  Confirm this class
                </Button>
              </div>
            )
          )}
        </div>
        {sheet.open && <ToCallOn sheet={sheet} tap={tap} wheel={!madeUp} />}
      </div>
    </div>
  );
}
