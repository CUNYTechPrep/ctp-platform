"use client";

import { ChevronDown, EyeOff, ScanSearch } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";

import type { Post } from "@/components/homework/use-interview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { hiddenIn, hideSecrets, LOOK_FOR, MAX_FILE_BYTES, MAX_LOG_CHARS, MIN_LOG_CHARS, prepareLog, type LogAdvice } from "@/lib/homework/ai-log";
import { DIMENSIONS, type Dimension } from "@/lib/homework/entry";
import { keepSession, SESSION_DAYS } from "@/lib/homework/kept-sessions";
import { cn } from "@/lib/utils";

/** Puts turns from the log in the claim for one dimension. False when there's no room. */
export type OnUse = (turns: string, dimension: Dimension) => boolean;

const NO_ANSWER = "The platform can't be reached right now. Try again in a moment.";

/** A ref for something that takes the place of the button they pressed, so the keyboard doesn't lose its place. */
const focusWhenShown = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

function LookYourself() {
  return (
    <div className="grid gap-2">
      <p>Look through your log for a moment like one of these:</p>
      <ul className="grid list-disc gap-1 pl-5">
        {LOOK_FOR.map((moment) => (
          <li key={moment}>{moment}</li>
        ))}
      </ul>
    </div>
  );
}

function Advice({ advice: { moments, advice }, onUse }: { advice: LogAdvice; onUse: OnUse }) {
  /** Which claim each exchange went into, by its turns. */
  const [used, setUsed] = useState<Record<string, string>>({});
  const [noRoom, setNoRoom] = useState<string | null>(null);
  return (
    <div className="grid gap-4">
      {moments.length === 0 ? (
        <p>Nothing in this part stood out. That happens when the agent did most of the work. Try another session.</p>
      ) : (
        <ul className="grid gap-3">
          {moments.map(({ turns, why }) => (
            <li key={turns} className="grid gap-2 rounded-lg border border-border p-4">
              <blockquote className="border-l-2 border-primary pl-3 font-mono text-sm whitespace-pre-wrap wrap-anywhere">{turns}</blockquote>
              <p>{why}</p>
              {used[turns] ? (
                <p ref={focusWhenShown} tabIndex={-1} className="text-sm text-muted-foreground">
                  Added to {used[turns]}.
                </p>
              ) : (
                <div role="group" aria-label="Add to your entry" className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">Add to:</span>
                  {DIMENSIONS.map(({ id, name }) => (
                    <Button
                      key={id}
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const added = onUse(turns, id);
                        setNoRoom(added ? null : turns);
                        if (added) setUsed((now) => ({ ...now, [turns]: name }));
                      }}
                    >
                      {name}
                    </Button>
                  ))}
                </div>
              )}
              {noRoom === turns && (
                <p role="alert" className="text-sm text-destructive">
                  There&apos;s no room for this one there. Make what&apos;s in that box shorter, and add it again.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <p>
        <span className="font-semibold">Next time:</span> {advice}
      </p>
      <p className="text-sm text-muted-foreground">This page doesn&apos;t keep these. Add what you want to use, then say in your own words why it was good work.</p>
    </div>
  );
}

/** Paste a log, see what would be sent, cut what's private, and get suggestions for the weekly entry. It sits closed above the box for the turns, and opens there. */
export function LogHelper({ keeps = false, itemId, userId, toClaude, post, onUse }: { /** Keeps the cleaned session in this browser, for their profile. */ keeps?: boolean; itemId: string; userId: string; /** False when Haiku isn't set up. */ toClaude: boolean; post: Post; onUse: OnUse }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  /** What's in the box is only the end of a file. */
  const [rawIsEnd, setRawIsEnd] = useState(false);
  const [ready, setReady] = useState<{ text: string; shortened: boolean } | null>(null);
  const [advice, setAdvice] = useState<LogAdvice | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [out, setOut] = useState(false);

  /** Where the browser keeps this session, and what it was before they changed it. `key` is null when it didn't keep it. */
  const [session, setSession] = useState<{ key: string | null; first: string } | null>(null);

  function keep(text: string, key?: string): string | null {
    try {
      return keepSession(localStorage, userId, text, { key });
    } catch {
      // Reading `localStorage` can throw too, when it's turned off.
      return null;
    }
  }

  const suggestions = useRef<HTMLDivElement>(null);
  /** The id of the box to go on in, once it's on the page. */
  const goTo = useRef<string | null>(null);
  useEffect(() => {
    if (!goTo.current) return;
    document.getElementById(goTo.current)?.focus();
    goTo.current = null;
  });
  useEffect(() => {
    // Only from here, or from the button that just went away. They may be typing in another box by now.
    const at = document.activeElement;
    if (advice && (at === document.body || document.getElementById(panel)?.contains(at))) suggestions.current?.focus();
  }, [advice, panel]);
  // Next to the button, because the panel may be closed when the answer comes.
  const status = busy ? "Reading your log…" : advice ? "Your suggestions are ready." : problem && !open ? "That didn't work. Open this to see why." : "";

  const hidden = ready ? hiddenIn(ready.text) : 0;

  /** `kept` is what "Start over" goes back to. */
  function prepare(text: string, kept?: string) {
    const next = prepareLog(text);
    setAdvice(null);
    if (next.text.length < MIN_LOG_CHARS) {
      setProblem("There's too little to read here. Copy more of the session and paste it.");
      return;
    }
    setProblem(null);
    goTo.current = "log-ready";
    // Start over and Look it over again is still the same session.
    if (keeps) setSession({ first: next.text, key: keep(next.text, session?.first === next.text ? (session.key ?? undefined) : undefined) });
    setReady({ ...next, shortened: next.shortened || (kept !== undefined && rawIsEnd) });
    // A file can be too big for a box, so what was said in it is enough.
    setRaw(kept ?? next.text);
    if (kept === undefined) setRawIsEnd(next.shortened);
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setProblem("That file is too big. Copy the part you want to talk about, and paste it.");
      return;
    }
    const text = await file.text().catch(() => null);
    if (text === null) setProblem("That file couldn't be read. Pick it again, or copy the part you want to talk about, and paste it.");
    else prepare(text);
  }

  function startOver() {
    goTo.current = "log-raw";
    setReady(null);
    setProblem(null);
    setOut(false);
  }

  async function send() {
    if (!ready) return;
    setBusy(true);
    setProblem(null);
    setOut(false);
    // Once more, because they may have typed or pasted something here.
    const answer = await post(`/api/homework/items/${encodeURIComponent(itemId)}/log`, { openedBy: userId, log: hideSecrets(ready.text).trim().slice(0, MAX_LOG_CHARS) });
    setBusy(false);
    const data = (answer?.data ?? {}) as { advice?: LogAdvice; message?: string };
    if (answer?.status === 200 && data.advice?.written) {
      setProblem("No good suggestions came back for this log. You can send it again, and each time counts as one of your logs for today.");
      setOut(true);
    } else if (answer?.status === 200 && data.advice) {
      setAdvice(data.advice);
      setRaw("");
      setReady(null);
    } else {
      setProblem(data.message ?? NO_ANSWER);
      setOut(!answer || answer.status >= 500);
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          <ScanSearch aria-hidden="true" /> {toClaude ? "Find good turns with AI" : "What to look for"}
          <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
        </Button>
        <p role="status" className={cn("text-sm text-muted-foreground", open && "sr-only")}>
          {status}
        </p>
      </div>
      {/* Only hidden when it's closed, so a log they pasted is still there. */}
      <div id={panel} hidden={!open} className={cn("min-w-0 gap-4 rounded-lg border border-border bg-muted/40 p-4", open && "grid")}>
        {toClaude && (
          <p className="text-sm text-muted-foreground">
            Paste a whole session with your coding agent, and get suggestions for what to turn in. You choose. You aren&apos;t graded by AI, and what it says has no bearing on the FE ladder.
          </p>
        )}
        {!toClaude ? (
          <LookYourself />
        ) : ready ? (
          <div className="grid gap-2">
            <Label htmlFor="log-ready">This is what goes to Claude</Label>
            <Textarea id="log-ready" rows={12} className="font-mono text-sm" value={ready.text} readOnly={busy} maxLength={MAX_LOG_CHARS} aria-describedby="log-ready-note" onChange={({ target: { value } }) => {
                setReady({ ...ready, text: value });
                // What they cut goes from the kept one too.
                if (session?.key) setSession({ ...session, key: keep(value, session.key) });
              }} />
            <p id="log-ready-note" className="text-sm text-muted-foreground">
              Keys, passwords and email addresses that we recognize are hidden. We can&apos;t know them all, so read it and cut anything private.{ready.shortened && " It was long, so only the last part is here."} CTP doesn&apos;t save it.{session?.key && <> This browser keeps what&apos;s in this box for {SESSION_DAYS} days, for you alone. It&apos;s on your dashboard, under “Your agent logs”, and you can delete it there.</>}
            </p>
            {session && !session.key && <p role="status" className="text-sm">Your browser didn&apos;t keep a copy of this session, so it isn&apos;t on your dashboard. You can still send it.</p>}
            {hidden > 0 && (
              <p className="flex items-center gap-2 text-sm">
                <EyeOff className="size-4 shrink-0" aria-hidden="true" />
                <span>{hidden === 1 ? "1 thing that looks like a key or password is hidden." : `${hidden} things that look like keys or passwords are hidden.`} If a real key was in your log, replace it with a new one.</span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy || ready.text.trim().length < MIN_LOG_CHARS} onClick={() => void send()}>
                {busy ? "Reading…" : "Send it and get suggestions"}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={startOver}>
                Start over
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="log-raw">The whole session</Label>
              <Textarea id="log-raw" rows={4} className="max-h-64 font-mono text-sm" value={raw} aria-describedby="log-raw-note" onChange={(event) => {
                  setRaw(event.target.value);
                  if (!event.target.value.trim()) setRawIsEnd(false);
                }} />
              <p id="log-raw-note" className="text-sm text-muted-foreground">
                Nothing is sent yet. First you see what would go, and you can cut it down.
              </p>
              <Button type="button" size="sm" className="w-fit" disabled={!raw.trim()} onClick={() => prepare(raw, raw)}>
                Look it over
              </Button>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="log-file">Or pick the session&apos;s file</Label>
              <Input id="log-file" type="file" accept=".jsonl,.json,.txt,.md,.log" onChange={(event) => void pick(event)} />
            </div>
          </div>
        )}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        {toClaude && out && ready && <LookYourself />}
        {advice && (
          <div ref={suggestions} role="group" aria-label="Suggestions" tabIndex={-1}>
            <Advice advice={advice} onUse={onUse} />
          </div>
        )}
      </div>
    </div>
  );
}
