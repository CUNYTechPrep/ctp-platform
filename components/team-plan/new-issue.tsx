"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Combobox } from "@/components/ctp/combobox";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MAX_DONE, MAX_TITLE, TYPES, type CardLink } from "@/lib/brainstorm/board";
import type { NewIssue, NewIssuePage } from "@/lib/brainstorm/new-issue";
import type { Published, PublishList, Row } from "@/lib/brainstorm/outgoing";
import { SIZES, type Size } from "@/lib/team-plan/sizes";

import { Publish } from "./publish";
import { talk } from "./talk";

const PATH = "/api/me/team-issues";
const SELECT = "h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm";
/** It can wait for this many others, like the server says. */
const MOST = 5;
const WORDS = { label: "What goes to GitHub", nothing: "There's nothing to put on GitHub.", stays: "This doesn't go to GitHub", send: () => "Put it on GitHub", sending: "Putting it on GitHub…", later: "Change it" };
const nameOf = ({ title, team }: CardLink) => `${title}${team ? ` (${team})` : ""}`;

const LOST = "We lost the connection, so it may be on GitHub already. Look in the Backlog before you try again.";

const Field = ({ id, label, children }: { id: string; label: string; children: ReactNode }) => <div className="grid content-start gap-1.5"><Label htmlFor={id}>{label}</Label>{children}</div>;

/** What a new issue is about, and then exactly what goes to GitHub. */
export function NewIssueForm({ page: { teamId, others, form }, back }: { page: NewIssuePage; back: { href: string; text: string; /** In a sentence. */ called: string } }) {
  const router = useRouter();
  const id = useId();
  const [title, setTitle] = useState("");
  const [done, setDone] = useState("");
  const [size, setSize] = useState<Size | null>(null);
  const [type, setType] = useState<NewIssue["type"]>(TYPES[0]);
  const [waitsFor, setWaitsFor] = useState<CardLink[]>([]);
  const [find, setFind] = useState("");
  /** One more with each press that asks for the list. */
  const [asked, setAsked] = useState(0);
  const [asking, setAsking] = useState(false);
  /** The list is there, and it's of these words. */
  const [open, setOpen] = useState(false);
  /** It's on GitHub, or it may be, so it isn't sent twice. */
  const [sent, setSent] = useState(false);
  /** No answer came, so it may be there. */
  const [lost, setLost] = useState(false);
  const [says, setSays] = useState("");
  const [help, setHelp] = useState("");
  const first = useRef<HTMLInputElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const goBack = useRef(false);
  useAskBeforeLeaving(() => !sent && (title.trim() !== "" || done.trim() !== ""), "What you typed isn't on GitHub yet, and leaving loses it. Leave anyway?");
  useEffect(() => {
    if (help) note.current?.focus();
  }, [help]);
  // The buttons of the list are gone by then, and the boxes can change again.
  useEffect(() => {
    if (open || !goBack.current) return;
    goBack.current = false;
    first.current?.focus();
  }, [open]);

  async function send(list: string) {
    const answer = await talk<Published>(PATH, { method: "PUT", body: JSON.stringify({ list }) }, LOST);
    setLost(answer === LOST);
    return answer;
  }
  async function ask(): Promise<PublishList | string> {
    setAsking(true);
    setLost(false);
    const issue: NewIssue = { teamId, title: title.trim(), done: done.trim(), size, type, waitsFor: waitsFor.map(({ key }) => key) };
    const answer = await talk<PublishList | { is: "help"; help: string }>(PATH, { method: "POST", body: JSON.stringify(issue) });
    setAsking(false);
    if (typeof answer === "string" || answer.is === "list") return answer;
    setHelp(answer.help);
    return "";
  }
  function onDone(rows: Row[] | null) {
    const made = rows?.find(({ is }) => is === "new");
    if (!rows || !made || made.result.is === "skipped") return;
    setSent(true);
    if (!rows.every(({ result }) => result.is === "done")) return;
    toast.success("It's in the Backlog");
    router.push(back.href);
  }

  const left = others.filter(({ key }) => !waitsFor.some((one) => one.key === key));
  return (
    <form
      aria-label="New issue"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (asking || open) return;
        setHelp("");
        if (!title.trim()) {
          setSays("Give it a title.");
          return first.current?.focus();
        }
        setSays("");
        setAsked((before) => before + 1);
      }}
    >
      {help && (
        <div ref={note} tabIndex={-1} role="alert" className="grid gap-2 rounded-lg border-2 border-primary p-4">
          <p>{help}</p>
          <p>Is this about your app? <a href={form} target="_blank" rel="noreferrer" className="text-link underline underline-offset-4">Add it on GitHub<span className="sr-only">, in a new tab</span></a>.</p>
        </div>
      )}
      <fieldset disabled={asking || open || sent} className="grid min-w-0 gap-4">
        <Field id={`${id}-title`} label="Title">
          <Input ref={first} id={`${id}-title`} value={title} maxLength={MAX_TITLE} aria-invalid={says !== "" || undefined} aria-describedby={`${id}-says`} onChange={(event) => { setTitle(event.target.value); setSays(""); }} />
          <p id={`${id}-says`} role="alert" className="text-sm font-medium empty:sr-only">{says}</p>
        </Field>
        <Field id={`${id}-done`} label="Done when">
          <Textarea id={`${id}-done`} rows={3} value={done} maxLength={MAX_DONE} aria-describedby={`${id}-help`} onChange={(event) => setDone(event.target.value)} />
          <p id={`${id}-help`} className="text-sm text-muted-foreground">What someone can check, one thing on each line.</p>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${id}-size`} label="Size">
            <select id={`${id}-size`} className={SELECT} value={size ?? ""} onChange={(event) => setSize((event.target.value || null) as Size | null)}>
              <option value="">No size yet</option>
              {Object.entries(SIZES).map(([key, { name, points }]) => <option key={key} value={key}>{name}, {points} {points === 1 ? "point" : "points"}</option>)}
            </select>
          </Field>
          <Field id={`${id}-type`} label="Kind">
            <select id={`${id}-type`} className={SELECT} value={type} onChange={(event) => setType(event.target.value as NewIssue["type"])}>
              {TYPES.map((one) => <option key={one} value={one}>{one.slice("type: ".length)}</option>)}
            </select>
          </Field>
        </div>
        {size === "large" && <p className="text-sm text-muted-foreground">A large one takes the whole sprint. Can it be two smaller ones?</p>}
        <div className="grid gap-1.5">
          {/* The box has the same name for a screen reader. */}
          <span aria-hidden="true" className="text-sm leading-none font-medium">Waits for</span>
          {waitsFor.length > 0 && (
            <ul aria-label="Waits for" className="grid gap-1">
              {waitsFor.map((one) => (
                <li key={one.key} className="flex items-center gap-2">
                  <span className="min-w-0 wrap-anywhere">{nameOf(one)}</span>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Doesn't wait for ${nameOf(one)}`} onClick={() => setWaitsFor(waitsFor.filter((other) => other !== one))}><X aria-hidden="true" className="size-4" /></Button>
                </li>
              ))}
            </ul>
          )}
          {waitsFor.length < MOST && (
            <Combobox
              label="Waits for"
              value={find}
              options={left.map((one) => ({ value: nameOf(one), id: one.key }))}
              noMatch="No open issue with these words."
              onChange={setFind}
              onPick={({ id: by }) => {
                const one = left.find(({ key }) => key === by);
                setFind("");
                if (one) setWaitsFor([...waitsFor, one]);
              }}
            />
          )}
          <p className="text-sm text-muted-foreground">Find what has to be done first. Leave it empty when nothing has to.</p>
        </div>
      </fieldset>
      <Publish publishing={null} pending={false} asked={asked} ask={ask} send={send} words={WORDS} onOpen={setOpen} onDone={onDone} onLater={() => { goBack.current = true; }} />
      {lost && <Button asChild variant="outline" className="w-fit"><a href={`/me/sprint/planning?${new URLSearchParams({ team: teamId })}`} target="_blank" rel="noreferrer">Look in the Backlog<span className="sr-only">, in a new tab</span></a></Button>}
      {sent ? (
        <Button asChild className="w-fit"><Link href={back.href}>Go to {back.called}</Link></Button>
      ) : !open && (
        <div className="grid gap-2">
          <div className="flex flex-wrap gap-3">
            <Button type="submit" className="aria-disabled:opacity-50" aria-disabled={asking || undefined}>Add to the Backlog</Button>
            <Button asChild variant="ghost"><Link href={back.href}>Cancel</Link></Button>
          </div>
          <p className="text-sm text-muted-foreground">First you see exactly what goes to GitHub, where everyone who can open your repo sees it.</p>
        </div>
      )}
    </form>
  );
}
