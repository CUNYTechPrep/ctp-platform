"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shortModel } from "@/lib/ai/brought";
import type { FellowBackend } from "@/lib/ai/brought-keys";
import { KEY_NAME_MAX } from "@/lib/ai/key-owner";

import { ShownKey, type Made } from "./new-key";

const LIST = new Intl.ListFormat("en");
const SEARCH_FROM = 9;
const UNCLEAR = "We couldn't tell if the key was made. If it's in the list of keys, turn it off there and make a new one.";

/** A key for the backend of a partner whose project they work on. It's apart from their other keys. */
export function NewPartnerKey({ backend: { short, name: backend, partner, teams, models: offered, lastDay } }: { backend: FellowBackend }) {
  const [name, setName] = useState("");
  const [models, setModels] = useState<string[]>(offered);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const id = useId();
  useAskBeforeLeaving(() => busy, "Your key is being made, and you only see it here. Leave anyway?");
  const shown = offered.filter((scope) => shortModel(scope).toLowerCase().includes(search.trim().toLowerCase()));

  async function make(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) return setError("Give the key a name.");
    if (models.length === 0) return setError("Pick at least one model.");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/me/keys/partner", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ backend: short, name: name.trim(), models }) });
      const body = (await response.json().catch(() => null)) as { key?: string; name?: string; expires?: string | null; message?: string } | null;
      if (response.ok && body?.key) setMade({ value: body.key, name: body.name ?? name.trim(), expires: body.expires ?? null });
      // An answer that we can't read can be about a key that's there.
      else setError(body?.message ?? UNCLEAR);
    } catch {
      setError(UNCLEAR);
    } finally {
      setBusy(false);
    }
  }

  if (made) return <ShownKey made={made} team={null} />;
  return (
    <section aria-labelledby={`${id}-title`} className="grid max-w-xl gap-6">
      <div className="grid gap-2">
        <h2 id={`${id}-title`} className="font-heading text-xl font-semibold break-words">New key for {backend}</h2>
        <p className="text-sm">It&apos;s only for your work on {LIST.format(teams)}. {partner} owns this backend, not CTP. They see your name and that you have a key. This platform doesn&apos;t show them what you write, but they may be able to read your prompts and the answers through their AI provider.</p>
        <p className="text-sm text-muted-foreground">You see the key once, right after you make it. Have a place ready for it, like the settings of the tool you make it for.</p>
      </div>
      <form onSubmit={(event) => void make(event)} className="grid gap-6" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input id={`${id}-name`} value={name} maxLength={KEY_NAME_MAX} disabled={busy} autoComplete="off" aria-describedby={`${id}-about`} onChange={(event) => setName(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">Like the project, so you don&apos;t mix it up with your other keys. Staff can read it too.</p>
        </div>
        <fieldset className="grid gap-3" disabled={busy}>
          <legend className="mb-2 text-sm font-medium">Models</legend>
          {offered.length >= SEARCH_FROM && <Input type="search" aria-label="Search the models" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />}
          <div className="grid max-h-80 gap-2 overflow-y-auto">
            {shown.map((scope) => (
              <div key={scope} className="flex items-center gap-2">
                <Checkbox id={`${id}-${scope}`} checked={models.includes(scope)} onCheckedChange={(on) => setModels(offered.filter((one) => (one === scope ? on === true : models.includes(one))))} disabled={busy} />
                <Label htmlFor={`${id}-${scope}`} className="min-w-0 py-1 break-all">{scope}</Label>
              </div>
            ))}
            {shown.length === 0 && <p className="text-sm text-muted-foreground">No model has that in its name.</p>}
          </div>
        </fieldset>
        <p className="text-sm text-muted-foreground">It works until {lastDay}, or until you leave the team. It has limits of its own, in tokens.</p>
        {error && <p role="alert" className="text-sm font-medium">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Making the key..." : "Make the key"}</Button>
          {busy ? <Button type="button" variant="outline" disabled>Cancel</Button> : <Button asChild variant="outline"><Link href="/me/keys">Cancel</Link></Button>}
        </div>
      </form>
    </section>
  );
}
