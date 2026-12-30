"use client";

import { useId } from "react";

import { selectClass } from "./people/select-class";
import { HelpIcon } from "@/components/ctp/help-icon";
import { Label } from "@/components/ui/label";
import { LIMIT_NAMES } from "@/lib/ai/limit-names";
import type { ModelName } from "@/lib/ai/models";

/** What happens to each model. One that isn't here stays as it is. */
export type ModelChanges = Partial<Record<ModelName, "give" | "take">>;
export const listsOf = (changes: ModelChanges) => {
  const of = (what: "give" | "take") => (Object.keys(changes) as ModelName[]).filter((name) => changes[name] === what);
  return { give: of("give"), take: of("take") };
};

/** One list for several people or teams, who can have different models now. */
export function GiveModels({ models, changes, onChange, disabled }: { models: readonly ModelName[]; changes: ModelChanges; onChange: (changes: ModelChanges) => void; disabled: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <p className="flex items-center gap-1 text-sm font-medium sm:col-span-2">
        Models <HelpIcon about="the models someone may use" />
      </p>
      {models.map((name) => (
        <div key={name} className="grid gap-1.5">
          <Label htmlFor={`${id}-${name}`}>{LIMIT_NAMES[name]}</Label>
          <select id={`${id}-${name}`} className={selectClass} value={changes[name] ?? ""} disabled={disabled} onChange={({ target: { value } }) => { const { [name]: _, ...rest } = changes; onChange(value === "give" || value === "take" ? { ...rest, [name]: value } : rest); }}>
            <option value="">Leave as it is</option>
            <option value="give">Give</option>
            <option value="take">Take away</option>
          </select>
        </div>
      ))}
    </div>
  );
}

/** "give Speech, take away Text". */
export const changesInWords = (changes: ModelChanges) => {
  const { give, take } = listsOf(changes);
  const names = (list: ModelName[]) => list.map((name) => LIMIT_NAMES[name]).join(", ");
  return [...(give.length > 0 ? [`give ${names(give)}`] : []), ...(take.length > 0 ? [`take away ${names(take)}`] : [])].join("; ");
};
export const ABOUT_MODELS = "This says what they can make a key for. Taking one away also takes it off the keys they have, right away. Giving one doesn't change a key: they make a new one for it.";
