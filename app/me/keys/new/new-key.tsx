"use client";

import { Check, Copy, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { AmountBox, amountProblem } from "@/app/admin/tokens/amount-box";
import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { WhyBox } from "@/components/ctp/why-box";
import { firstPicks, ModelPicks } from "@/components/ctp/model-picks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NOTE_NEEDED, saysWhy } from "@/lib/admin/audit-note";
import { lastDay as dayOf } from "@/lib/ai/key-dates";
import { ENVIRONMENT_LABELS, KEY_NAME_MAX, type KeyEnvironment } from "@/lib/ai/key-owner";
import { LIMIT_NAMES, limitAmount, partsOf, PERIODS, type RouterLimit } from "@/lib/ai/limit-names";
import type { NewKeyPage } from "@/lib/ai/own-keys";
import { copyText } from "@/lib/copy-text";

const MAKING = "Your key is being made, and you only see it here. Leave anyway?";
const LEAVING = "You won't see this key again. Leave without saving it?";
export const SITES: Record<KeyEnvironment, string> = { STAGING: "Where your team tries things first.", PRODUCTION: "The live site of your project." };

const LIMITS = {
  SHARED: { name: "Shared with your other keys", about: "It spends the limits of your first key, so all of them together can't use more." },
  OWN: { name: "Its own", about: "What it uses doesn't count for your other keys." },
};
const usual = ({ value, unit, period }: RouterLimit) => (value === null ? "no limit" : value === 0 ? "turned off" : `${limitAmount(value, unit)} ${PERIODS[period]}`);

/** The router's, from the server's settings. Null when it isn't set here. */
export type Address = { address: string | null };
export type Made = { value: string; name: string; expires: string | null };

/** A form for one new key, and then the key itself, once. It's only in this page's memory, and gone when they leave. */
export function NewKey({ team, may, mixes, canShare, own, lastDay, address }: NewKeyPage & Address & { /** When a new one stops. Null for one without a last day. */ lastDay: string | null }) {
  const [name, setName] = useState("");
  const [models, setModels] = useState(() => firstPicks(may));
  const [environment, setEnvironment] = useState<KeyEnvironment | null>(null);
  const [share, setShare] = useState<keyof typeof LIMITS>(canShare ? "SHARED" : "OWN");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const id = useId();
  useAskBeforeLeaving(() => busy, MAKING);
  // The first key shares with nothing, so there's nothing to pick.
  const picks = own?.others ?? false;
  const boxes = own && (!picks || share === "OWN") ? (own.limits ?? []).filter(({ name: part }) => partsOf(models).includes(part)) : [];
  const rules = ({ max, unit }: RouterLimit) => ({ max, whole: unit === "credits" });
  const amounts = Object.fromEntries(boxes.flatMap(({ name: part }) => (typed[part]?.trim() ? [[part, Number(typed[part])]] : [])));
  const some = Object.keys(amounts).length > 0;
  const limits = some || (picks && share === "OWN") ? { limits: amounts, ...(some ? { note } : {}) } : {};

  async function make(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Give the key a name.");
    if (models.length === 0) return setError("Pick what the key is for.");
    if (team && !environment) return setError("Pick what the team uses it for.");
    if (boxes.some((limit) => amountProblem(typed[limit.name] ?? "", rules(limit)))) return setError("One of the limits isn't a number that fits.");
    if (some && !saysWhy(note)) return setError(NOTE_NEEDED);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/me/keys", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ name: name.trim(), models, ...(team ? { team: { id: team.id, environment } } : limits) }) });
      const body = (await response.json().catch(() => null)) as { key?: string; name?: string; expires?: string | null; message?: string } | null;
      if (response.ok && body?.key) setMade({ value: body.key, name: body.name ?? name.trim(), expires: body.expires ?? null });
      else setError(body?.message ?? "Try again in a moment.");
    } catch {
      setError("We couldn't tell if the key was made. If it's in the list of keys, turn it off there and make a new one.");
    } finally {
      setBusy(false);
    }
  }

  if (made) return <ShownKey made={made} team={team?.name ?? null} models={models} address={address} own={!team} />;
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
        <ModelPicks label="What it works for" may={may} mixes={mixes} picked={models} onPick={setModels} busy={busy} />
        {team && <Choice label="What the team uses it for" options={(Object.keys(SITES) as KeyEnvironment[]).map((value) => ({ value, name: ENVIRONMENT_LABELS[value], about: SITES[value] }))} value={environment} onPick={setEnvironment} busy={busy} />}
        <p className="text-sm text-muted-foreground">{lastDay ? `It works until ${lastDay}. ` : "It works until someone turns it off. "}{team ? "It shares the limits of the team's other keys." : !own && "It shares the limits of your other keys."}</p>
        {picks && canShare && <Choice label="Its limits" options={(Object.keys(LIMITS) as (keyof typeof LIMITS)[]).map((value) => ({ value, ...LIMITS[value] }))} value={share} onPick={setShare} busy={busy} />}
        {picks && !canShare && <p className="text-sm text-muted-foreground">It has limits of its own. What it uses doesn&apos;t count for your other keys.</p>}
        {boxes.length > 0 && (
          <fieldset className="grid gap-4">
            <legend className="mb-1 text-sm font-medium">Limits of this key</legend>
            <p className="text-sm text-muted-foreground">Leave a box empty for the limit of every key.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {boxes.map((limit) => <AmountBox key={limit.name} id={`${id}-${limit.name}`} label={LIMIT_NAMES[limit.name]} unit={`${limit.unit === "usd" ? "dollars" : "credits"} ${PERIODS[limit.period]}`} about={`Every key: ${usual(limit)}`} placeholder="Every key's" value={typed[limit.name] ?? ""} onChange={(text) => setTyped((before) => ({ ...before, [limit.name]: text }))} rules={rules(limit)} busy={busy} />)}
            </div>
            {some && <WhyBox value={note} onChange={setNote} needed disabled={busy} />}
          </fieldset>
        )}
        {error && <p role="alert" className="text-sm font-medium">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Making the key..." : "Make the key"}</Button>
          {busy ? <Button type="button" variant="outline" disabled>Cancel</Button> : <Button asChild variant="outline"><Link href="/me/ai#own-keys">Cancel</Link></Button>}
          <HelpIcon about={team ? "keys for a team" : "making a key"} className="-ml-1" />
        </div>
      </form>
    </section>
  );
}

export function Choice<Value extends string>({ label, options, value, onPick, busy }: { label: string; options: { value: Value; name: string; about: string }[]; value: Value | null; onPick: (value: Value) => void; busy: boolean }) {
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

/** What this repo's opencode.json reads (docs/opencode.md). */
const openCodeLines = (address: string, key: string) => `export CTP_CODING_URL="${address}"\nexport CTP_CODING_KEY="${key}"`;

function OpenCodeSettings({ lines }: { lines: string }) {
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  return (
    <div className="grid gap-2">
      <h3 className="font-heading text-base font-semibold">In OpenCode, for work on the platform</h3>
      <p>Put these two lines in the settings file of your shell, like <code className="font-mono">~/.bashrc</code> or <code className="font-mono">~/.zshrc</code>, and never in a file of the repo. Then open a new terminal in the repo and type <code className="font-mono">opencode</code>.</p>
      <pre className="rounded-lg bg-muted p-3 font-mono text-xs break-all whitespace-pre-wrap">{lines}</pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" variant="outline" onClick={() => void copyText(lines).then((worked) => setSaid(worked ? "copied" : "failed"))}>
          {said === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          Copy both lines
        </Button>
        <p role="status" className="text-muted-foreground">{said === "copied" ? "Copied" : said === "failed" ? "Your browser didn't let us copy. Select the lines instead." : ""}</p>
      </div>
    </div>
  );
}

/** The key, until they say that they saved it. Leaving in any other way asks first. */
export function ShownKey({ made: { value, name, expires }, team, models, address, own = false }: Address & { /** One of their own from CTP, and not a partner's or the team's. */ own?: boolean; made: Made; /** By the names that a tool sends. */ models: readonly string[]; /** Whose it is. Null for their own. */ team: string | null }) {
  const router = useRouter();
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  const saved = useRef(false);
  const box = useRef<HTMLInputElement>(null);
  const id = useId();

  useAskBeforeLeaving(() => !saved.current, LEAVING);
  useEffect(() => box.current?.focus(), []);

  function finish() {
    saved.current = true;
    router.push("/me/ai#own-keys");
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
      <div className="grid gap-2 text-sm">
        <h3 className="font-heading text-base font-semibold">How to use it</h3>
        <p>It works in tools that can use OpenAI&apos;s format{models.includes("code") && ", such as OpenCode. It doesn't work in Claude Code yet"}. Put these in the settings of the tool, with the key:</p>
        <dl className="grid gap-2">
          <div><dt className="text-muted-foreground">Address, often called the base URL</dt><dd>{address ? <code className="font-mono break-all select-all">{address}</code> : "Ask staff for it."}</dd></div>
          <div><dt className="text-muted-foreground">{models.length === 1 ? "Name of the model" : "Names of the models"}</dt><dd className="flex flex-wrap gap-x-4 gap-y-1">{models.map((model) => <code key={model} className="font-mono break-all select-all">{model}</code>)}</dd></div>
        </dl>
        {own && address && models.includes("code") && <OpenCodeSettings lines={openCodeLines(address, value)} />}
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        <li>Never put it in your code, a chat or an email.</li>
        <li>{expires ? `It works until ${dayOf(expires)}.` : "It works until someone turns it off."}</li>
        <li>If you lose it, turn it off and make a new one.</li>
      </ul>
      <div><Button onClick={finish}>I&apos;ve saved it</Button></div>
    </section>
  );
}
