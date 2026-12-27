"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { lastDay as dayOf } from "@/lib/ai/key-dates";
import { ENVIRONMENT_LABELS, KEY_NAME_MAX, type KeyEnvironment } from "@/lib/ai/key-owner";
import type { KeyKind } from "@/lib/ai/router-keys";
import { copyText } from "@/lib/copy-text";
import { askBeforeLeaving } from "@/lib/homework/ask-before-leaving";

const MAKING = "Your key is being made, and you only see it here. Leave anyway?";
const LEAVING = "You won't see this key again. Leave without saving it?";
const KINDS: Record<KeyKind, { name: string; about: string }> = {
  CODE: { name: "Claude Code", about: "It works for Claude Code and nothing else." },
  MODELS: { name: "The other models", about: "For code you write that calls a model. It doesn't work for Claude Code." },
};
const SITES: Record<KeyEnvironment, string> = { STAGING: "Where your team tries things first.", PRODUCTION: "The live site of your project." };

/** Asks before they leave this page, for as long as `losing` says so. The question for closing the tab is the browser's own. */
function useAskBeforeLeaving(losing: () => boolean, question: string) {
  const now = useRef(losing);
  useEffect(() => {
    now.current = losing;
  });
  useEffect(() => {
    const onLeave = (event: BeforeUnloadEvent) => {
      if (now.current()) event.preventDefault();
    };
    const stopAsking = askBeforeLeaving(() => now.current(), undefined, question);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      stopAsking();
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [question]);
}

type Made = { value: string; name: string; expires: string | null };

/** A form for one new key, and then the key itself, once. It's only in this page's memory, and gone when they leave. */
export function NewKey({ team, lastDay }: { /** Null for a key of their own. */ team: { id: string; name: string } | null; /** When a new one stops. Null for one without a last day. */ lastDay: string | null }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<KeyKind>("CODE");
  const [environment, setEnvironment] = useState<KeyEnvironment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const id = useId();
  useAskBeforeLeaving(() => busy, MAKING);

  async function make(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Give the key a name.");
    if (team && !environment) return setError("Pick what the team uses it for.");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/me/keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ name: name.trim(), ...(team ? { kind: "MODELS", team: { id: team.id, environment } } : { kind }) }) });
      const body = (await response.json().catch(() => null)) as { key?: string; name?: string; expires?: string | null; message?: string } | null;
      if (response.ok && body?.key) setMade({ value: body.key, name: body.name ?? name.trim(), expires: body.expires ?? null });
      else setError(body?.message ?? "Try again in a moment.");
    } catch {
      setError("We couldn't tell if the key was made. If it's in the list of keys, turn it off there and make a new one.");
    } finally {
      setBusy(false);
    }
  }

  if (made) return <ShownKey made={made} team={team?.name ?? null} />;
  return (
    <section aria-labelledby={`${id}-title`} className="grid max-w-xl gap-6">
      <div>
        <h2 id={`${id}-title`} className="font-heading text-xl font-semibold">New key{team && ` for ${team.name}`}</h2>
        <p className="text-sm text-muted-foreground">You see the key once, right after you make it. {team ? "Have the settings of your project open, so you can put it there." : "Have a place ready for it, like the settings of the tool you make it for."}</p>
      </div>
      <form onSubmit={(event) => void make(event)} className="grid gap-6" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input id={`${id}-name`} value={name} maxLength={KEY_NAME_MAX} disabled={busy} autoComplete="off" aria-describedby={`${id}-about`} onChange={(event) => setName(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">{team ? "Like the service it's for. Everyone on the team and staff can read it." : "Like “Laptop”, so you know which one to turn off when it gets lost. Staff can read it too."}</p>
        </div>
        {team ? (
          <Choice label="What the team uses it for" options={(Object.keys(SITES) as KeyEnvironment[]).map((value) => ({ value, name: ENVIRONMENT_LABELS[value], about: SITES[value] }))} value={environment} onPick={setEnvironment} busy={busy} />
        ) : (
          <Choice label="What it's for" options={(Object.keys(KINDS) as KeyKind[]).map((value) => ({ value, ...KINDS[value] }))} value={kind} onPick={setKind} busy={busy} />
        )}
        <p className="text-sm text-muted-foreground">{lastDay ? `It works until ${lastDay}. ` : "It works until someone turns it off. "}It shares the limits of {team ? "the team's" : "your"} other keys.</p>
        {error && <p role="alert" className="text-sm font-medium">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Making the key..." : "Make the key"}</Button>
          {busy ? <Button type="button" variant="outline" disabled>Cancel</Button> : <Button asChild variant="outline"><Link href="/me/keys">Cancel</Link></Button>}
        </div>
      </form>
    </section>
  );
}

function Choice<Value extends string>({ label, options, value, onPick, busy }: { label: string; options: { value: Value; name: string; about: string }[]; value: Value | null; onPick: (value: Value) => void; busy: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value ?? ""} onValueChange={(next) => onPick(next as Value)} disabled={busy}>
        <SelectTrigger id={id} className="w-full" aria-describedby={`${id}-about`}>
          <SelectValue placeholder="Pick one" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <p id={`${id}-about`} className="text-sm text-muted-foreground">{value ? options.find((option) => option.value === value)?.about : options.map(({ name, about }) => `${name}: ${about}`).join(" ")}</p>
    </div>
  );
}

/** The key, until they say that they saved it. Leaving in any other way asks first. */
export function ShownKey({ made: { value, name, expires }, team }: { made: Made; /** Whose it is. Null for their own. */ team: string | null }) {
  const router = useRouter();
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const saved = useRef(false);
  const box = useRef<HTMLInputElement>(null);
  const id = useId();

  useAskBeforeLeaving(() => !saved.current, LEAVING);
  useEffect(() => box.current?.focus(), []);

  function finish() {
    saved.current = true;
    router.push("/me/keys");
    router.refresh();
  }

  return (
    <section aria-labelledby={`${id}-title`} className="grid max-w-xl gap-4">
      <h2 id={`${id}-title`} className="font-heading text-xl font-semibold break-words">Your new key, {name}</h2>
      <Alert>
        <TriangleAlert aria-hidden="true" />
        <p className="mb-1 leading-none font-medium tracking-tight">You won&apos;t see this key again</p>
        <AlertDescription>
          <p>{team ? `Copy it now, and put it in the settings of the project of ${team}. The platform doesn't keep it, and your team can't see it here.` : "Copy it now, and put it where you use it. The platform doesn't keep it."}</p>
        </AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Input ref={box} readOnly value={value} aria-label="The key" className="font-mono" autoComplete="off" spellCheck={false} onFocus={(event) => event.target.select()} />
        <Button type="button" variant="outline" onClick={() => void copyText(value).then((worked) => setSaid(worked ? "copied" : "failed"))}>
          {said === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          Copy
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">{said === "copied" ? "Copied" : said === "failed" ? "Your browser didn't let us copy. Select the key instead." : ""}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Never put it in your code, a chat or an email.</li>
        <li>{expires ? `It works until ${dayOf(expires)}.` : "It works until someone turns it off."}</li>
        <li>If you lose it, turn it off and make a new one.</li>
      </ul>
      <div><Button onClick={finish}>I&apos;ve saved it</Button></div>
    </section>
  );
}
