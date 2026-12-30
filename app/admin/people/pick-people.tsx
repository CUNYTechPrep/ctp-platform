"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { BatchChoices } from "@/lib/admin/batch-words";
import type { PeopleFilters } from "@/lib/admin/people-filters";

import { BatchDialog, type Picked } from "./batch-dialog";

type Picks = { has: (id: string) => boolean; pick: (id: string, on: boolean) => void };
const Picking = createContext<Picks | null>(null);

/** The box in front of one person. */
export function PickOne({ id, name }: { id: string; name: string }) {
  const picks = useContext(Picking);
  return picks && <Checkbox aria-label={`Pick ${name}`} checked={picks.has(id)} onCheckedChange={(on) => picks.pick(id, on === true)} />;
}

/** Lets staff tick people in the list, or take everyone who matches, and change them together. Without `batch` it's only the list. */
export function PickPeople({ batch, ids, total, filters, children }: { batch: BatchChoices | null; /** Everyone on this page. */ ids: string[]; /** How many match, on all pages. */ total: number; filters: PeopleFilters; children: ReactNode }) {
  const id = useId();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [everyone, setEveryone] = useState(false);
  if (!batch) return children;

  const count = everyone ? total : ticked.size;
  const picked: Picked = everyone ? { filters } : { ids: [...ticked] };
  const take = (next: Iterable<string>) => {
    setEveryone(false);
    setTicked(new Set(next));
  };
  const has = (one: string) => everyone || ticked.has(one);
  const props = { picked, count, batch, onDone: () => take([]) };
  return (
    <Picking value={{ has, pick: (one, on) => take(on ? [...ticked, one] : (everyone ? ids : [...ticked]).filter((other) => other !== one)) }}>
      <div className="flex flex-col gap-3">
        <div role="group" aria-label="Change several people" className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-2">
            <Checkbox id={`${id}-page`} checked={ids.every(has) ? true : count > 0 ? "indeterminate" : false} onCheckedChange={(on) => take(on === true ? ids : [])} />
            <Label htmlFor={`${id}-page`}>{total > ids.length ? "This page" : "Everyone here"}</Label>
          </span>
          {total > ids.length && !everyone && (
            <Button type="button" size="sm" variant="ghost" onClick={() => { setTicked(new Set()); setEveryone(true); }}>
              Pick all {total}
            </Button>
          )}
          <span role="status" className="text-sm text-muted-foreground">
            {count === 0 ? "Nobody picked" : `${count} picked`}
          </span>
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {batch.backends && <BatchDialog what="backend" {...props} />}
            {batch.models && <BatchDialog what="models" {...props} />}
            {batch.tracks.length > 0 && <BatchDialog what="track" {...props} />}
            {batch.teams.length > 0 && <BatchDialog what="team" {...props} />}
            {batch.teaching.length > 0 && <BatchDialog what="teaching" {...props} />}
          </div>
        </div>
        {children}
      </div>
    </Picking>
  );
}
