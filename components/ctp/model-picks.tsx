"use client";

import { useId } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { LIMIT_NAMES } from "@/lib/ai/limit-names";
import { isMix, MODEL_ABOUT, MODELS, type ModelName } from "@/lib/ai/models";

/** Ticks what a new key is for, from what its owner may use. */
export function ModelPicks({ label = "What it's for", may, mixes, picked, onPick, busy }: { label?: string; may: readonly ModelName[]; /** One key can be for Claude Code and other models. */ mixes: boolean; picked: readonly ModelName[]; onPick: (picked: ModelName[]) => void; busy: boolean }) {
  const id = useId();
  const apart = !mixes && isMix(may);
  function pick(name: ModelName, on: boolean) {
    const next = MODELS.filter((one) => (one === name ? on : picked.includes(one)));
    // The two can't be on one key, so the last one they tick stays.
    onPick(apart && on ? next.filter((one) => (one === "code") === (name === "code")) : next);
  }
  return (
    <fieldset className="grid gap-3" aria-describedby={apart ? `${id}-apart` : undefined} disabled={busy}>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      {apart && <p id={`${id}-apart`} className="text-sm text-muted-foreground">For now a key is for Claude Code alone, or for the other models.</p>}
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {may.map((name) => (
          <div key={name} className="flex items-start gap-2">
            <Checkbox id={`${id}-${name}`} className="mt-0.5" checked={picked.includes(name)} onCheckedChange={(on) => pick(name, on === true)} aria-describedby={`${id}-${name}-about`} disabled={busy} />
            <div className="grid gap-0.5">
              <Label htmlFor={`${id}-${name}`}>{LIMIT_NAMES[name]}</Label>
              <p id={`${id}-${name}-about`} className="text-sm text-muted-foreground">{MODEL_ABOUT[name]}</p>
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

/** What's ticked first: Claude Code when they may use it, and otherwise everything they may use. */
export const firstPicks = (may: readonly ModelName[]): ModelName[] => (may.includes("code") ? ["code"] : [...may]);
