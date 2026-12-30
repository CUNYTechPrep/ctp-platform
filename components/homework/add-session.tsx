"use client";

import { ChevronDown, EyeOff, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { decodeFile, hiddenIn, MAX_FILE_BYTES, MAX_LOG_CHARS, prepareLog } from "@/lib/homework/ai-log";
import { keepSession, SESSION_DAYS } from "@/lib/homework/kept-sessions";
import { cn } from "@/lib/utils";

/** Paste a session with a coding agent or pick its file, cut what's private, and go on to pick turns from it. It's kept in this browser and sent nowhere. */
export function AddSession({ userId, onPick }: { userId: string; onPick: (text: string) => void }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [raw, setRaw] = useState("");
  const [rawIsEnd, setRawIsEnd] = useState(false);
  const [ready, setReady] = useState<{ text: string; shortened: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Where the browser keeps this session, and what it was before they changed it. `key` is null when it didn't keep it. */
  const [session, setSession] = useState<{ key: string | null; first: string } | null>(null);
  /** The box to go on in, once it's on the page. */
  const goTo = useRef<string | null>(null);
  useEffect(() => {
    if (!goTo.current) return;
    document.getElementById(goTo.current)?.focus();
    goTo.current = null;
  });

  function keep(text: string, key?: string): string | null {
    try {
      return keepSession(localStorage, userId, text, { key });
    } catch {
      // Reading `localStorage` can throw too, when it's turned off.
      return null;
    }
  }

  /** `kept` is what "Start over" goes back to. */
  function prepare(text: string, kept?: string) {
    const next = prepareLog(text);
    if (!next.text) {
      setProblem("Nothing to read was in there. Copy the session itself and paste it.");
      return;
    }
    setProblem(null);
    goTo.current = `${id}-ready`;
    // Start over and Look it over again is still the same session.
    setSession({ first: next.text, key: keep(next.text, session?.first === next.text ? (session.key ?? undefined) : undefined) });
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
    const text = await file.arrayBuffer().then((bytes) => decodeFile(new Uint8Array(bytes)), () => null);
    if (text === null) setProblem("That file couldn't be read. Pick it again, or copy the part you want to talk about, and paste it.");
    else prepare(text);
  }

  const hidden = ready ? hiddenIn(ready.text) : 0;
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="button" size="sm" variant="outline" className="w-fit" aria-expanded={open} aria-controls={`${id}-panel`} onClick={() => setOpen(!open)}>
          <Plus aria-hidden="true" /> Add a coding session
          <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden="true" />
        </Button>
        <HelpIcon about="adding a coding session" className="-ml-3" />
      </div>
      {/* Only hidden when it's closed, so a session they pasted is still there. */}
      <div id={`${id}-panel`} hidden={!open} className={cn("min-w-0 gap-4 rounded-lg border border-border bg-card p-4", open && "grid")}>
        {ready ? (
          <div className="grid min-w-0 gap-2">
            <Label htmlFor={`${id}-ready`}>Cut anything private</Label>
            <Textarea
              id={`${id}-ready`}
              rows={12}
              className="font-mono text-sm"
              value={ready.text}
              maxLength={MAX_LOG_CHARS}
              aria-describedby={`${id}-ready-note`}
              onChange={({ target: { value } }) => {
                setReady({ ...ready, text: value });
                // What they cut goes from the kept one too.
                if (session?.key) setSession({ ...session, key: keep(value, session.key) });
              }}
            />
            <p id={`${id}-ready-note`} className="text-sm text-muted-foreground">
              Keys, passwords and email addresses that we recognize are hidden. We can&apos;t know them all.{ready.shortened && " It was long, so only the last part is here."} Nothing is sent, and CTP doesn&apos;t save it.
              {session?.key && ` This browser keeps it for ${SESSION_DAYS} days, for you alone. You can delete it under Agent logs on your dashboard.`}
            </p>
            {session && !session.key && (
              <p role="status" className="text-sm">
                Your browser didn&apos;t keep a copy of this session. You can still pick turns from it now.
              </p>
            )}
            {hidden > 0 && (
              <p className="flex items-center gap-2 text-sm">
                <EyeOff className="size-4 shrink-0" aria-hidden="true" />
                <span>{hidden === 1 ? "1 thing that looks like a key or password is hidden." : `${hidden} things that look like keys or passwords are hidden.`} If a real key was in your session, replace it with a new one.</span>
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!ready.text.trim()} onClick={() => onPick(ready.text)}>
                Pick turns from it
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  goTo.current = `${id}-raw`;
                  setReady(null);
                }}
              >
                Start over
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor={`${id}-raw`}>The whole session</Label>
              <Textarea
                id={`${id}-raw`}
                rows={4}
                className="max-h-64 font-mono text-sm"
                value={raw}
                aria-describedby={`${id}-raw-note`}
                onChange={(event) => {
                  setRaw(event.target.value);
                  if (!event.target.value.trim()) setRawIsEnd(false);
                }}
              />
              <p id={`${id}-raw-note`} className="text-sm text-muted-foreground">
                Paste it here. It stays in this browser.
              </p>
              <p className="text-sm">
                To get its file: in Claude Code, type <code className="font-mono">/export session.txt</code>. For OpenCode, run <code className="font-mono">opencode session list</code> in the same folder, then <code className="font-mono">opencode export</code> with the session&apos;s ID and <code className="font-mono">&gt; session.json</code>.
              </p>
              <Button type="button" size="sm" className="w-fit" disabled={!raw.trim()} onClick={() => prepare(raw, raw)}>
                Look it over
              </Button>
            </div>
            <div className="grid min-w-0 gap-2">
              <Label htmlFor={`${id}-file`}>Or pick the session&apos;s file</Label>
              <Input id={`${id}-file`} type="file" accept=".jsonl,.json,.txt,.md,.log" onChange={(event) => void pick(event)} />
            </div>
          </>
        )}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
    </div>
  );
}
