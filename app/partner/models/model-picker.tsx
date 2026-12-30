"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";

import { HelpIcon } from "@/components/ctp/help-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { MOST_MODELS, nameForModel, providerModelSchema, readTokens } from "@/lib/ai/brought";
import type { PartnerModel } from "@/lib/ai/partner-models";

import { send } from "./send";

type Picked = { model: string; name: string; /** As typed. Empty for no limit. */ limit: string };
const toPicked = ({ model, name, limit }: PartnerModel): Picked => ({ model, name, limit: limit === null ? "" : limit.toLocaleString("en-US") });

/** Picks what fellows can use, from what the partner's own endpoint says it has, and by typing a name that isn't in the list. */
export function ModelPicker({ short, canOffer, offered }: { short: string; canOffer: readonly string[]; offered: readonly PartnerModel[] }) {
  const router = useRouter();
  const id = useId();
  const [picked, setPicked] = useState<Picked[]>(() => offered.map(toPicked));
  const [search, setSearch] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  /** What a save would take away. Keys go by the name, so one that comes back with another name is gone for them too. */
  const [gone, setGone] = useState<string[]>([]);
  const saveButton = useRef<HTMLButtonElement>(null);
  const start = JSON.stringify(offered.map(toPicked));
  const same = JSON.stringify(picked) === start;
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const found = canOffer.filter((model) => words.every((word) => model.toLowerCase().includes(word)));
  const isOn = (model: string) => picked.some((one) => one.model === model);

  function add(model: string) {
    setError(null);
    if (picked.length >= MOST_MODELS) return setError(`You can offer up to ${MOST_MODELS} models.`);
    setPicked([...picked, { model, name: nameForModel(model, picked.map(({ name }) => name)), limit: "" }]);
  }
  const remove = (model: string) => setPicked(picked.filter((one) => one.model !== model));

  function addTyped() {
    const model = providerModelSchema.safeParse(typed.trim());
    if (!model.success) return setError(model.error.issues[0]!.message);
    if (!isOn(model.data)) add(model.data);
    setTyped("");
  }

  async function save(sure = false) {
    const offers = picked.map(({ limit, ...one }) => ({ ...one, limit: readTokens(limit) }));
    if (offers.some(({ limit }) => limit === undefined)) return setError("A limit is a whole number of tokens. Leave it empty for no limit.");
    const taken = offered.filter(({ model, name }) => !picked.some((one) => one.model === model && one.name === name)).map(({ name }) => `${short}/${name}`);
    if (taken.length > 0 && !sure) {
      setError(null);
      setGone(taken);
      return setAsking(true);
    }
    setBusy(true);
    setError(null);
    const saved = await send("/api/partner/backends", "PUT", { short, offers });
    setBusy(false);
    setAsking(false);
    if (saved.ok) toast.success("Saved", { description: "It can take a minute until every key follows." });
    else setError(saved.message);
    router.refresh();
  }

  return (
    <div className="grid gap-6">
      {canOffer.length > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-search`}>Search the models your provider has</Label>
          <Input id={`${id}-search`} type="search" autoComplete="off" value={search} onChange={(event) => setSearch(event.target.value)} />
          <p role="status" className="text-sm text-muted-foreground">{words.length > 0 ? `${found.length} of ${canOffer.length} models` : `${canOffer.length} ${canOffer.length === 1 ? "model" : "models"}`}</p>
          {found.length > 0 ? (
            <ul aria-label="Models your provider has" className="grid max-h-80 gap-1 overflow-y-auto rounded-lg border border-border p-3">
              {found.map((model) => (
                <li key={model} className="flex items-center gap-2">
                  <Checkbox id={`${id}-${model}`} checked={isOn(model)} onCheckedChange={(on) => (on === true ? add(model) : remove(model))} disabled={busy} />
                  <Label htmlFor={`${id}-${model}`} className="min-w-0 py-1 font-normal break-all">{model}</Label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No model has that in its name. You can add it by its full name below.</p>
          )}
        </div>
      ) : (
        <p className="text-sm">Your provider gave no list of models, so add them by name.</p>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-typed`}>Add one by name</Label>
        <div className="flex flex-wrap gap-2">
          <Input id={`${id}-typed`} className="min-w-48 flex-1" autoComplete="off" spellCheck={false} maxLength={150} value={typed} onChange={(event) => setTyped(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addTyped(); } }} disabled={busy} aria-describedby={`${id}-typed-about`} />
          <Button type="button" variant="outline" onClick={addTyped} disabled={busy || typed.trim() === ""}>Add</Button>
        </div>
        <p id={`${id}-typed-about`} className="text-sm text-muted-foreground">The list can be missing some. Type the name your provider uses, exactly.</p>
      </div>
      <div className="grid gap-2">
        <h3 className="font-heading text-base font-semibold">What fellows can use</h3>
        {picked.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing yet. Tick a model, then press Save.</p>
        ) : (
          <ul aria-label="What fellows can use" className="divide-y divide-border rounded-lg border border-border">
            {picked.map(({ model, name, limit }) => {
              const wrong = readTokens(limit) === undefined;
              return (
                <li key={model} className="flex flex-wrap items-end justify-between gap-3 p-4">
                  <div className="min-w-0"><p className="font-medium break-all">{short}/{name}</p><p className="text-sm break-all text-muted-foreground">{model}</p></div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-limit-${model}`}>Tokens a month<span className="sr-only"> for {name}</span></Label>
                      <Input id={`${id}-limit-${model}`} inputMode="numeric" autoComplete="off" className="w-40" placeholder="No limit" value={limit} onChange={(event) => setPicked(picked.map((one) => (one.model === model ? { ...one, limit: event.target.value } : one)))} disabled={busy} aria-invalid={wrong ? true : undefined} />
                    </div>
                    <Button type="button" variant="ghost" onClick={() => remove(model)} disabled={busy}>Remove<span className="sr-only"> {name}</span></Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {error && <p role="alert" className="text-sm font-medium">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button ref={saveButton} type="button" onClick={() => void save()} disabled={busy || same}>{busy ? "Saving..." : "Save"}</Button>
        <HelpIcon about="picking models" className="-ml-2" />
        {!same && !busy && <p className="text-sm text-muted-foreground">Not saved yet.</p>}
      </div>
      <Dialog open={asking} onOpenChange={(open) => { if (!open && !busy) setAsking(false); }}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto" onCloseAutoFocus={(event) => { event.preventDefault(); saveButton.current?.focus(); }}>
          <DialogHeader>
            <DialogTitle>{gone.length === 1 ? "Take this model away?" : "Take these models away?"}</DialogTitle>
            <DialogDescription>{gone.length === 1 ? "It stops" : "They stop"} working for every fellow and team who uses {gone.length === 1 ? "it" : "them"}.</DialogDescription>
          </DialogHeader>
          <ul aria-label="Models you take away" className="grid gap-1 text-sm font-medium break-all">{gone.map((name) => <li key={name}>{name}</li>)}</ul>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setAsking(false)} disabled={busy}>Go back</Button>
            <Button type="button" variant="destructive" onClick={() => void save(true)} disabled={busy}>{busy ? "Saving..." : "Take away and save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
