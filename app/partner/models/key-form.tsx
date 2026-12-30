"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import { addressProblem, asksAgain, backendNameSchema, FORMATS, KEY_HEADERS, KEY_MIN, newShortSchema, PROVIDERS, type Extras, type Format } from "@/lib/ai/brought";

import { send } from "./send";

type Pair = { name: string; value: string };
type Provider = (typeof PROVIDERS)[number]["id"] | "other";
const HEADER_WORDS: Record<(typeof KEY_HEADERS)[number], string> = { authorization: "Authorization, with Bearer", "x-api-key": "x-api-key", "api-key": "api-key" };
const usualHeader = (format: Format) => (format === "anthropic" ? "x-api-key" : "authorization");

type Uploaded = { /** Why it isn't in, in the router's own words. They never have the key in them, and ones that would aren't shown. */ refused: string } | { refused: null; /** CTP looks at it before fellows can use it. */ waits: boolean };
async function uploadKey(upload: string, ticket: string, body: { key: string } & Record<string, unknown>): Promise<Uploaded> {
  try {
    const response = await fetch(upload, { method: "POST", mode: "cors", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store", headers: { Authorization: `Bearer ${ticket}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const answer = (await response.json().catch(() => null)) as { status?: unknown; error?: { message?: unknown } } | null;
    if (response.ok) return { refused: null, waits: answer?.status === "needs_approval" };
    // What's missing then is for CTP to set.
    if (response.status === 503) return { refused: "CTP's classroom router can't take keys right now, so nothing changed. Tell CTP, and try again later." };
    const said = answer?.error?.message;
    return { refused: typeof said === "string" && said.length <= 400 && !said.toLowerCase().includes(body.key.toLowerCase()) ? said : "The classroom router didn't take this key. Check the address and the key." };
  } catch {
    return { refused: "Your browser couldn't reach the classroom router, or didn't get an answer. Go to your models to see if the key is there before you try again." };
  }
}

/**
 * Puts an AI key in the router. The platform only gives a ticket for it: the key goes from this page straight to the router,
 * and its box has no name, so the browser never sends it anywhere by itself.
 */
export function KeyForm({ replace }: { /** Puts it in place of the one of this backend. */ replace?: { short: string; format: Format; address: string; extras: Extras; /** It isn't approved now. */ waits: boolean } }) {
  const router = useRouter();
  const id = useId();
  const first = replace ? (PROVIDERS.find(({ address }) => address === replace.address)?.id ?? "other") : "anthropic";
  const [provider, setProvider] = useState<Provider>(first);
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [format, setFormat] = useState<Format>(replace?.format ?? "openai");
  const [address, setAddress] = useState(first === "other" ? (replace?.address ?? "") : "");
  const [key, setKey] = useState("");
  const [header, setHeader] = useState<(typeof KEY_HEADERS)[number] | null>(null);
  const [testModel, setTestModel] = useState("");
  // The values stay in the router, so whoever puts in another key types them again. Without them it would be another setup.
  const again = (names: string[] = []) => names.map((name) => ({ name, value: "" }));
  const [headers, setHeaders] = useState<Pair[]>(() => again(replace?.extras.headers));
  const [query, setQuery] = useState<Pair[]>(() => again(replace?.extras.query));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = PROVIDERS.find((one) => one.id === provider);
  const using = known ?? { format, address: address.trim() };
  const had = (replace?.extras.headers.length ?? 0) + (replace?.extras.query.length ?? 0) > 0;
  const names = (list: Pair[]) => list.map((pair) => pair.name);
  const approval = replace ? asksAgain(replace, { address: using.address, extras: { headers: names(headers), query: names(query) } }) : null;
  const providers = replace ? PROVIDERS.filter((one) => one.format === replace.format) : PROVIDERS;

  function problem(): string | null {
    if (!replace) {
      const wrong = [backendNameSchema.safeParse(name), newShortSchema.safeParse(short.trim())].find(({ success }) => !success);
      if (wrong?.error) return wrong.error.issues[0]!.message;
    }
    const wrongAddress = addressProblem(using.address);
    if (wrongAddress) return wrongAddress;
    if (!key.trim()) return "Paste the key.";
    if (key.trim().length < KEY_MIN) return `A key has at least ${KEY_MIN} characters. Paste all of it.`;
    if ([address, name, short, testModel, ...names(headers), ...names(query)].some((text) => text.toLowerCase().includes(key.trim().toLowerCase()))) return "The key is in one of the other boxes too. It only goes in the box for the key.";
    if (!known && [...headers, ...query].some((pair) => !pair.name.trim() || !pair.value.trim())) return "Fill in both boxes of each extra value, or remove it.";
    return null;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const wrong = problem();
    setError(wrong);
    if (wrong) return;
    setBusy(true);
    const to = replace?.short ?? short.trim();
    const asked = await send<{ ticket: string; upload: string }>("/api/partner/backends/key", "POST", replace ? { action: "replace", short: to } : { action: "create", short: to, name: name.trim() });
    if (!asked.ok) {
      setBusy(false);
      return setError(asked.message);
    }
    const pairs = (list: Pair[]) => (list.length > 0 ? Object.fromEntries(list.map((pair) => [pair.name.trim(), pair.value.trim()])) : null);
    const [moreHeaders, moreQuery] = known ? [null, null] : [pairs(headers), pairs(query)];
    const result = await uploadKey(asked.answer.upload, asked.answer.ticket, { format: using.format, address: using.address, key: key.trim(), ...(!known && header ? { key_header: header } : {}), ...(moreHeaders ? { headers: moreHeaders } : {}), ...(moreQuery ? { query: moreQuery } : {}), ...(!known && testModel.trim() ? { test_model: testModel.trim() } : {}) });
    setBusy(false);
    if (result.refused !== null) return setError(result.refused);
    // It's in the router now, so nothing here needs it anymore.
    setKey("");
    setHeaders((now) => again(replace && names(now)));
    setQuery((now) => again(replace && names(now)));
    toast.success(`${replace ? "The new key works" : "Your key works. Now pick the models"}${replace && result.waits ? ". CTP looks at it before fellows can use it" : ""}`);
    if (!replace) router.push(`/partner/models/${to}`);
    router.refresh();
  }

  return (
    <form onSubmit={(event) => void save(event)} method="post" noValidate autoComplete="off" className="grid max-w-xl gap-5">
      {!replace && (
        <>
          <Box id={`${id}-name`} label="Name" about="What fellows and CTP call it, like the name of your company." value={name} onChange={setName} max={40} busy={busy} />
          <Box id={`${id}-short`} label="Short name" about="Small letters, digits and -. It goes in front of each model, like acme/haiku. You can't change it later." value={short} onChange={setShort} max={20} busy={busy} />
        </>
      )}
      <Pick id={`${id}-provider`} label="Provider" value={provider} onPick={(next) => setProvider(next as Provider)} options={[...providers.map((one) => ({ value: one.id, name: one.name })), { value: "other", name: "Another one" }]} about={known ? known.address : "Any address that takes requests in Anthropic's or OpenAI's format. CTP looks at it before fellows can use it, because their prompts go there."} busy={busy} />
      {!known && (
        <>
          {!replace && <Pick id={`${id}-format`} label="Format" value={format} onPick={(next) => setFormat(next as Format)} options={Object.entries(FORMATS).map(([value, name]) => ({ value, name }))} about="Which of the two its requests look like." busy={busy} />}
          <Box id={`${id}-address`} label="Address" about="Like https://llm.example.com/v1, without anything after a ?." value={address} onChange={setAddress} max={300} busy={busy} />
        </>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-key`}>API key</Label>
        <Input id={`${id}-key`} type="password" autoComplete="new-password" spellCheck={false} maxLength={1000} className="font-mono" value={key} onChange={(event) => setKey(event.target.value)} disabled={busy} aria-describedby={`${id}-key-about`} />
        <p id={`${id}-key-about`} className="text-sm text-muted-foreground">Make an ordinary key for this alone, with a spending limit. One that manages your whole account isn&apos;t taken. This platform never gets it, and afterwards you and CTP only see its last four characters.</p>
      </div>
      {!known && (
        <details open={had || undefined} className="rounded-lg border border-border p-4">
          <summary className="cursor-pointer text-sm font-medium">If it needs more than a key</summary>
          <div className="mt-4 grid gap-5">
            <Pick id={`${id}-header`} label="Where the key goes" value={header ?? usualHeader(using.format)} onPick={(next) => setHeader(next as (typeof KEY_HEADERS)[number])} options={KEY_HEADERS.map((value) => ({ value, name: HEADER_WORDS[value] }))} about="The header that the provider reads it from." busy={busy} />
            <Box id={`${id}-test`} label="A chat model to try" about="Only when the address has no list of models. The router sends it one very small message to check the key." value={testModel} onChange={setTestModel} max={150} busy={busy} />
            <Pairs label="Extra headers" one="header" about="They're kept like the key, so a second credential can go here." pairs={headers} onChange={setHeaders} busy={busy} />
            <Pairs label="Extra values in the address" one="value" about="Like api-version. The provider's logs can have these, so never put a credential here." pairs={query} onChange={setQuery} busy={busy} />
          </div>
        </details>
      )}
      {approval && (
        <p role="status" className="text-sm font-medium">
          {approval === "yes" ? "This changes the address or what goes along with it, so CTP has to approve it again. Fellows can't use these models from when you save until then." : "Type the same extra values as before. If one is different, CTP has to approve it again, and fellows can't use these models until then."}
        </p>
      )}
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
      <div className="flex items-center gap-1"><Button type="submit" disabled={busy}>{busy ? "Checking the key..." : replace ? "Check and use this key" : "Check and connect"}</Button><HelpIcon about="connecting a key" /></div>
    </form>
  );
}

const Box = ({ id, label, about, value, onChange, max, busy }: { id: string; label: string; about: string; value: string; onChange: (text: string) => void; max: number; busy: boolean }) => (
  <div className="grid gap-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} autoComplete="off" spellCheck={false} maxLength={max} value={value} onChange={(event) => onChange(event.target.value)} disabled={busy} aria-describedby={`${id}-about`} />
    <p id={`${id}-about`} className="text-sm text-muted-foreground">{about}</p>
  </div>
);

const Pick = ({ id, label, value, onPick, options, about, busy }: { id: string; label: string; value: string; onPick: (value: string) => void; options: { value: string; name: string }[]; about: string; busy: boolean }) => (
  <div className="grid gap-1.5">
    <Label htmlFor={id}>{label}</Label>
    <Select value={value} onValueChange={onPick} disabled={busy}>
      <SelectTrigger id={id} className="w-full" aria-describedby={`${id}-about`}><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((option) => <SelectItem key={option.value} value={option.value}>{option.name}</SelectItem>)}</SelectContent>
    </Select>
    <p id={`${id}-about`} className="text-sm break-words text-muted-foreground">{about}</p>
  </div>
);

const MOST_PAIRS = 5;
function Pairs({ label, one, about, pairs, onChange, busy }: { label: string; one: string; about: ReactNode; pairs: Pair[]; onChange: (pairs: Pair[]) => void; busy: boolean }) {
  const set = (at: number, more: Partial<Pair>) => onChange(pairs.map((pair, index) => (index === at ? { ...pair, ...more } : pair)));
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <p className="text-sm text-muted-foreground">{about}</p>
      {pairs.map((pair, at) => (
        <div key={at} className="flex flex-wrap gap-2">
          <Input aria-label={`Name of ${one} ${at + 1}`} autoComplete="off" spellCheck={false} maxLength={64} className="min-w-32 flex-1" value={pair.name} onChange={(event) => set(at, { name: event.target.value })} disabled={busy} />
          <Input aria-label={`Value of ${one} ${at + 1}`} type="password" autoComplete="new-password" maxLength={500} className="min-w-32 flex-1" value={pair.value} onChange={(event) => set(at, { value: event.target.value })} disabled={busy} />
          <Button type="button" variant="ghost" onClick={() => onChange(pairs.filter((_, index) => index !== at))} disabled={busy}>Remove<span className="sr-only"> {one} {at + 1}</span></Button>
        </div>
      ))}
      {pairs.length < MOST_PAIRS && <div><Button type="button" variant="outline" size="sm" onClick={() => onChange([...pairs, { name: "", value: "" }])} disabled={busy}>Add a {one}</Button></div>}
    </fieldset>
  );
}
