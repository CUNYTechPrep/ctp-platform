"use client";

import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Fit } from "@/lib/ai/backends";
import { ENVIRONMENT_LABELS, isTeam, type KeyEnvironment, type KeyHolder } from "@/lib/ai/key-owner";
import type { KeyKind } from "@/lib/ai/router-keys";
import { dayInNewYork, latestDay, nextMiddleOfMay, standing } from "@/lib/ai/key-dates";
import { copyText } from "@/lib/copy-text";

import { AnswerNote } from "./answer-note";
import { closeListFirst, EnvironmentBox, OwnerBox, ownerIn } from "./owner-box";
import { sendChange, type Answer } from "./send-change";

const URL = "/api/admin/router-keys/create";

type Made = { key: string; linked: boolean; recorded: boolean; /** Null for a person. */ team: KeyEnvironment | null; name: string; until: string | null; /** They picked a last day and the router didn't take it. */ noEnd: boolean };

const KINDS: Record<KeyKind, { name: string; about: string }> = {
  CODE: { name: "Claude Code", about: "It only works for Claude Code, and has a budget for each month." },
  MODELS: { name: "Models", about: "It works for the router's other models, for trying things on their own computer. It doesn't work for Claude Code." },
};

/** Makes a key for a person or a team and shows it once. It's only in this dialog, and gone when the dialog closes. */
export function CreateKey({ people, now, checks = false, room = {} }: { /** And teams. */ people: KeyHolder[]; now: Date; /** The router can say if one more key fits in what there is. */ checks?: boolean; /** What a new key of each kind can still take, in words. */ room?: Partial<Record<KeyKind, string>> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [picksKind, setPicksKind] = useState<KeyKind>("CODE");
  const [environment, setEnvironment] = useState<KeyEnvironment | null>(null);
  const [lastDay, setLastDay] = useState("");
  const [noLastDay, setNoLastDay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Whether one more key of this kind fits, as soon as they picked the kind. */
  const [fits, setFits] = useState<{ kind: KeyKind; answer: Answer } | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const about = useId();
  const day = useId();
  const keyBox = useRef<HTMLInputElement>(null);

  const picked = ownerIn(people, text);
  const team = picked && isTeam(picked) ? picked : null;
  // Only a key for the models can be a team's.
  const kind = team ? "MODELS" : picksKind;
  const answer = fits?.kind === kind ? fits.answer : null;
  // When it can't be checked they can still try, and the router says no if it has to.
  const full = answer !== null && !answer.ok && answer.over.length > 0;

  async function look(next: KeyKind) {
    if (checks) setFits({ kind: next, answer: await sendChange(URL, { kind: next }, { method: "POST", check: true }) });
  }

  async function create() {
    if (!picked || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ ...(team ? { userId: null, team: { id: team.id, environment } } : { userId: picked.id }), kind, lastDay: noLastDay ? null : lastDay }) });
      const body = (await response.json().catch(() => null)) as { key?: string; linked?: boolean; recorded?: boolean; expires?: string | null; message?: string; over?: Fit[] } | null;
      if (response.ok && body?.key) setMade({ key: body.key, linked: body.linked === true, recorded: body.recorded === true, team: team && environment, name: picked.name, until: standing({ expires: body.expires ?? undefined }, now), noEnd: !noLastDay && !body.expires });
      else if (body?.over) setFits({ kind, answer: { ok: false, message: body.message ?? "No key was made.", over: body.over } });
      else setError(body?.message ?? "Try again in a moment.");
    } catch {
      setError("We couldn't tell if the key was made. Look for a new one in the table in a minute, before you try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (made) setSaid((await copyText(made.key)) ? "copied" : "failed");
  }

  function finish() {
    setOpen(false);
    setMade(null);
    setSaid(null);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // The key can't be shown again, so a stray click or Escape doesn't close it. Done does.
        if (busy || made) return;
        setText("");
        setPicksKind("CODE");
        setEnvironment(null);
        setLastDay(nextMiddleOfMay(now));
        setNoLastDay(false);
        setError(null);
        setFits(null);
        setOpen(next);
        if (next) void look("CODE");
      }}
    >
      <DialogTrigger asChild>
        <Button disabled={people.length === 0}>Create key</Button>
      </DialogTrigger>
      {made ? (
        <DialogContent
          key="made"
          className="[&>button:last-child]:hidden"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            keyBox.current?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{made.team ? `${ENVIRONMENT_LABELS[made.team]} key for ${made.name}` : `Key for ${made.name}`}</DialogTitle>
            <DialogDescription>{made.team ? "Copy it now and put it in the settings of the team's project, or send it only to the person who does." : "Copy it now and send it only to them."} Nobody can see it again after you press Done.{made.until && ` It ${made.until}.`}</DialogDescription>
          </DialogHeader>
          {!made.linked && (
            <Alert variant="destructive">
              <p className="mb-1 font-medium">It isn&apos;t linked to {made.name}</p>
              <AlertDescription>The key works. In a minute or so it&apos;s in the table, and there you can choose who owns it.</AlertDescription>
            </Alert>
          )}
          {!made.recorded && (
            <Alert variant="destructive">
              <p className="mb-1 font-medium">The audit log isn&apos;t complete</p>
              <AlertDescription>The key works. The log says that you asked for it, but we couldn&apos;t add that it was made. Tell whoever looks after the platform.</AlertDescription>
            </Alert>
          )}
          {made.noEnd && (
            <Alert variant="destructive">
              <p className="mb-1 font-medium">It has no last day</p>
              <AlertDescription>The classroom router doesn&apos;t take one yet. The key works until staff stop it.</AlertDescription>
            </Alert>
          )}
          <div className="flex gap-2">
            <Input ref={keyBox} readOnly value={made.key} aria-label="The key" className="font-mono" autoComplete="off" spellCheck={false} onFocus={(event) => event.target.select()} />
            <Button type="button" variant="outline" onClick={() => void copy()}>
              {said === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              Copy
            </Button>
          </div>
          <p role="status" className="min-h-5 text-sm text-muted-foreground">
            {said === "copied" ? "Copied" : said === "failed" ? "Your browser didn't let us copy. Select the key instead." : ""}
          </p>
          <DialogFooter>
            <Button onClick={finish}>Done</Button>
          </DialogFooter>
        </DialogContent>
      ) : (
        <DialogContent key="pick" className="grid-cols-1" onEscapeKeyDown={closeListFirst}>
          <DialogHeader>
            <DialogTitle>Create a key</DialogTitle>
            <DialogDescription>For the classroom router. You see it once, so have a place ready for it.</DialogDescription>
          </DialogHeader>
          <OwnerBox owners={people} text={text} busy={busy} onText={(next) => {
            setText(next);
            // A team's key is another kind, so it's looked at again.
            const owner = ownerIn(people, next);
            const needs = owner && isTeam(owner) ? "MODELS" : picksKind;
            if (needs !== kind) void look(needs);
          }} />
          {team && <EnvironmentBox value={environment} onPick={setEnvironment} busy={busy} />}
          <div className="grid gap-1.5">
            <Select value={kind} onValueChange={(next) => { setPicksKind(next as KeyKind); void look(next as KeyKind); }} disabled={busy || team !== null}>
              <SelectTrigger className="w-full" aria-label="What it's for" aria-describedby={about}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(KINDS).map(([value, { name }]) => (
                  <SelectItem key={value} value={value}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p id={about} className="text-sm text-muted-foreground">
              {team ? "It works for the router's other models. A team's key is never for Claude Code." : KINDS[kind].about}{room[kind] && ` ${room[kind]}`}
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={day}>Last day</Label>
            <Input id={day} type="date" value={lastDay} min={dayInNewYork(now)} max={latestDay(now)} aria-describedby={`${day}-about`} disabled={busy || noLastDay} onChange={(event) => setLastDay(event.target.value)} />
            <p id={`${day}-about`} className="text-sm text-muted-foreground">
              {noLastDay ? "The key works until staff stop it." : "The key stops at the end of this day, New York time."}
            </p>
            <Label className="flex min-h-9 items-center gap-2 font-normal">
              <Checkbox checked={noLastDay} onCheckedChange={(checked) => setNoLastDay(checked === true)} disabled={busy} /> No last day
            </Label>
          </div>
          {(full || answer?.ok) && <AnswerNote answer={answer} />}
          {error && (
            <Alert variant="destructive">
              <p className="mb-1 font-medium">There&apos;s no key to show</p>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button onClick={() => void create()} disabled={busy || full || !picked || (team !== null && environment === null) || (!noLastDay && !lastDay)}>
              {busy ? "Creating..." : "Create key"}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
