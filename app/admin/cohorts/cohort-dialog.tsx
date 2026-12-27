"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cohortSchema, SEASON_LABELS, SEASONS, type SeasonName } from "@/lib/cohorts/cohorts";
import type { CohortPage } from "@/lib/cohorts/service";

import { keysIn, sendCohortChange, someKeys } from "./send";

type Values = { name: string; season: SeasonName | ""; year: string; startsOn: string; endsOn: string };
type Editable = Pick<CohortPage, "id" | "name" | "season" | "year" | "startsOn" | "endsOn">;

const valuesOf = (cohort: Editable | null): Values => ({ name: cohort?.name ?? "", season: cohort?.season ?? "", year: cohort ? String(cohort.year) : "", startsOn: cohort?.startsOn ?? "", endsOn: cohort?.endsOn ?? "" });

/** Adds a cohort, or with one changes its name and days. */
export function CohortDialog({ cohort, pausedKeys = 0, resumingKeys = 0 }: { cohort: Editable | null; /** Keys that finishing it paused. */ pausedKeys?: number; /** The ones of these that a later last day turns on again. */ resumingKeys?: number }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState(() => valuesOf(cohort));
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = cohortSchema.safeParse({ ...values, id: cohort?.id ?? null, year: values.year.trim() === "" ? NaN : Number(values.year) });
    if (!parsed.success) return setProblems(Object.fromEntries(parsed.error.issues.map(({ path, message }) => [String(path[0]), message]).reverse()));
    setProblems({});
    setBusy(true);
    const sent = await sendCohortChange("", parsed.data, (body) => {
      if (!cohort) return `${parsed.data.name} was added`;
      const { keys, stillPaused } = keysIn(body);
      return ["The cohort was saved.", keys > 0 && `${keys} router ${keys === 1 ? "key works" : "keys work"} again.`, stillPaused > 0 && `${stillPaused} ${stillPaused === 1 ? "is" : "are"} still paused. Resume ${stillPaused === 1 ? "it" : "them"} on the Keys page.`].filter(Boolean).join(" ");
    });
    setBusy(false);
    if (!sent.ok) return;
    setOpen(false);
    if (cohort) router.refresh();
    else router.push(`/admin/cohorts/${sent.slug}`);
  }

  const field = (name: keyof Values, label: string, children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string; disabled: boolean }) => ReactNode) => (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      {children({ id: `${id}-${name}`, "aria-invalid": Boolean(problems[name]), "aria-describedby": problems[name] ? `${id}-${name}-problem` : undefined, disabled: busy })}
      {problems[name] && <p id={`${id}-${name}-problem`} className="text-sm text-destructive">{problems[name]}</p>}
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setValues(valuesOf(cohort));
          setProblems({});
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={cohort ? "outline" : "default"}>{cohort ? "Edit" : "Add a cohort"}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{cohort ? `Edit ${cohort.name}` : "Add a cohort"}</DialogTitle>
          <DialogDescription>{cohort ? "After the last day, TAs and instructors of this cohort can't open its homework, and its fellows can become alumni." : "Also one that's over, so its alumni can be added to it."}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
          {field("name", "Name", (props) => <Input {...props} value={values.name} placeholder="Spring 2027" onChange={(event) => set({ name: event.target.value })} />)}
          <div className="grid gap-4 sm:grid-cols-2">
            {field("season", "Season", (props) => (
              <Select value={values.season} onValueChange={(season) => set({ season: season as SeasonName })} disabled={busy}>
                <SelectTrigger {...props} className="w-full">
                  <SelectValue placeholder="Choose a season" />
                </SelectTrigger>
                <SelectContent>
                  {SEASONS.map((season) => (
                    <SelectItem key={season} value={season}>{SEASON_LABELS[season]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
            {field("year", "Year", (props) => <Input {...props} inputMode="numeric" value={values.year} onChange={(event) => set({ year: event.target.value })} />)}
            {field("startsOn", "First day", (props) => <Input {...props} type="date" value={values.startsOn} onChange={(event) => set({ startsOn: event.target.value })} />)}
            {field("endsOn", "Last day", (props) => <Input {...props} type="date" value={values.endsOn} onChange={(event) => set({ endsOn: event.target.value })} />)}
          </div>
          {pausedKeys > 0 && <p className="text-sm text-muted-foreground">Finishing this cohort paused {someKeys(pausedKeys)}. {resumingKeys > 0 && `With a last day that hasn't come yet, ${someKeys(resumingKeys)} of fellows ${resumingKeys === 1 ? "works" : "work"} again. `}Its alumni stay alumni, and their keys stay paused. Staff can resume one on the Keys page.</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
