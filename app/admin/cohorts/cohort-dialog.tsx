"use client";

import { useRouter } from "next/navigation";
import { Fragment, useId, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cohortSchema } from "@/lib/cohorts/cohorts";
import type { CohortPage } from "@/lib/cohorts/service";
import { TERM_LABELS, TERMS, type TermName } from "@/lib/semesters";

import { keysIn, sendCohortChange, someKeys } from "./send";

type Values = { name: string; fallStartsOn: string; fallEndsOn: string; springStartsOn: string; springEndsOn: string };
type Editable = Pick<CohortPage, "id" | "name" | "semesters">;

const DAYS = { FALL: ["fallStartsOn", "fallEndsOn"], SPRING: ["springStartsOn", "springEndsOn"] } as const satisfies Record<TermName, readonly [keyof Values, keyof Values]>;
const valuesOf = (cohort: Editable | null): Values => {
  const of = (term: TermName) => cohort?.semesters.find((one) => one.term === term);
  return { name: cohort?.name ?? "", fallStartsOn: of("FALL")?.startsOn ?? "", fallEndsOn: of("FALL")?.endsOn ?? "", springStartsOn: of("SPRING")?.startsOn ?? "", springEndsOn: of("SPRING")?.endsOn ?? "" };
};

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
    const parsed = cohortSchema.safeParse({ ...values, id: cohort?.id ?? null });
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
          <DialogDescription>{cohort ? "Fall runs until spring's first day. From then on the TAs and instructors of fall can't open its homework. After spring's last day the cohort is over, and its fellows can become alumni." : "A cohort is a full year. You can add one that's over too, so its alumni can be put in it."}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
          {field("name", "Name", (props) => <Input {...props} value={values.name} placeholder="C13" onChange={(event) => set({ name: event.target.value })} />)}
          {TERMS.map((term) => (
            <fieldset key={term} className="grid min-w-0 gap-4 sm:grid-cols-2">
              <legend className="mb-2 font-medium">{TERM_LABELS[term]}</legend>
              {DAYS[term].map((name, index) => (
                <Fragment key={name}>{field(name, index === 0 ? "First day" : "Last day", (props) => <Input {...props} type="date" value={values[name]} onChange={(event) => set({ [name]: event.target.value })} />)}</Fragment>
              ))}
            </fieldset>
          ))}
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
