"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { TOTAL } from "@/components/ctp/partner-notice";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { shortModel } from "@/lib/ai/brought";
import type { FellowBackend } from "@/lib/ai/brought-keys";
import { ENVIRONMENT_LABELS, KEY_NAME_MAX, type KeyEnvironment } from "@/lib/ai/key-owner";

import { Choice, ShownKey, SITES, type Address, type Made } from "./new-key";

const LIST = new Intl.ListFormat("en");
const SEARCH_FROM = 9;
const UNCLEAR = "We couldn't tell if the key was made. If it's in the list of keys, turn it off there and make a new one.";

/** A key for the backend of a partner whose project they work on: their own, or the one that their team's hosted project uses. */
export function NewPartnerKey({ backend: { short, name: backend, partner, teams, models: offered, lastDay: ownLastDay }, team = null, address }: Address & { backend: FellowBackend; /** Null for a key of their own. */ team?: Pick<FellowBackend["teams"][number], "id" | "name" | "lastDay"> | null }) {
  const lastDay = team?.lastDay ?? ownLastDay;
  const [environment, setEnvironment] = useState<KeyEnvironment | null>(null);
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
    if (team && !environment) return setError("Pick what the team uses it for.");
    if (models.length === 0) return setError("Pick at least one model.");
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/me/keys/partner", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ backend: short, name: name.trim(), models, ...(team ? { team: { id: team.id, environment } } : {}) }) });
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

  if (made) return <ShownKey made={made} team={team?.name ?? null} models={models} address={address} />;
  return (
    <section aria-labelledby={`${id}-title`} className="grid max-w-xl gap-6">
      <div className="grid gap-2">
        <h2 id={`${id}-title`} className="font-heading text-xl font-semibold break-words">New key for {backend}{team && `, for ${team.name}`}</h2>
        <p className="text-sm">{team ? `It's for the hosted project of ${team.name}, never for your own computer.` : `It's only for your work on ${LIST.format(teams.map(({ name }) => name))}.`} {partner} owns this backend, not CTP. They see {team ? "your team's name and that it has" : "your name and that you have"} a key. {TOTAL} This platform doesn&apos;t show them {team ? "what your project sends, but they may be able to read it" : "what you write, but they may be able to read your prompts"} and the answers through their AI provider.{team && " That's also what people type into your project, so tell them."}</p>
        <p className="text-sm text-muted-foreground">You see the key once, right after you make it. {team ? "Have the settings of your project open, so you can put it there." : "Have a place ready for it, like the settings of the tool you make it for."}</p>
      </div>
      <form onSubmit={(event) => void make(event)} className="grid gap-6" noValidate>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-name`}>Name</Label>
          <Input id={`${id}-name`} value={name} maxLength={KEY_NAME_MAX} disabled={busy} autoComplete="off" aria-describedby={`${id}-about`} onChange={(event) => setName(event.target.value)} />
          <p id={`${id}-about`} className="text-sm text-muted-foreground">{team ? "Like the service it's for. Everyone on the team and staff can read it." : "Like the project, so you don't mix it up with your other keys. Staff can read it too."}</p>
        </div>
        {team && <Choice label="What the team uses it for" options={(Object.keys(SITES) as KeyEnvironment[]).map((value) => ({ value, name: ENVIRONMENT_LABELS[value], about: SITES[value] }))} value={environment} onPick={setEnvironment} busy={busy} />}
        <fieldset className="grid gap-3" disabled={busy}>
          <legend className="mb-2 text-sm font-medium">Models</legend>
          {offered.length >= SEARCH_FROM && <Input type="search" aria-label="Search the models" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />}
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
        <p className="text-sm text-muted-foreground">It works until {lastDay}, {team ? "or until the partner isn't on the project anymore. Put in a new one before then." : "or until you leave the team."} It has limits of its own, in tokens.</p>
        {error && <p role="alert" className="text-sm font-medium">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{busy ? "Making the key..." : "Make the key"}</Button>
          {busy ? <Button type="button" variant="outline" disabled>Cancel</Button> : <Button asChild variant="outline"><Link href="/me/ai#own-keys">Cancel</Link></Button>}
          <HelpIcon about={"keys for a partner's project"} className="-ml-1" />
        </div>
      </form>
    </section>
  );
}
