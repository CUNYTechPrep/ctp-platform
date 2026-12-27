"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/semesters";
import type { TeamRow, TeamsPage } from "@/lib/teams/service";
import { teamSchema } from "@/lib/teams/teams";

import { sendTeamChange } from "../../send";

const NO_SECTION = "none";
type Values = { name: string; track: TrackName | ""; sectionId: string; project: string; projectUrl: string };
const valuesOf = (team: TeamRow | null, mine: TrackName[]): Values => ({ name: team?.name ?? "", track: team?.track ?? (mine.length === 1 ? mine[0]! : ""), sectionId: team?.section?.id ?? NO_SECTION, project: team?.project ?? "", projectUrl: team?.projectUrl ?? "" });

/** Adds a team, or with one changes its name, section and project. */
export function TeamDialog({ page: { cohort, term, sections, mine }, team }: { page: TeamsPage; team: TeamRow | null }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState(() => valuesOf(team, mine));
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = teamSchema.safeParse({ ...values, projectUrl: values.projectUrl.trim(), sectionId: values.sectionId === NO_SECTION ? null : values.sectionId, id: team?.id ?? null, cohortId: cohort.id, term });
    if (!parsed.success) return setProblems(Object.fromEntries(parsed.error.issues.map(({ path, message }) => [String(path[0]), message]).reverse()));
    setProblems({});
    setBusy(true);
    const sent = await sendTeamChange("", parsed.data, team ? "The team was saved" : `${parsed.data.name} was added`);
    setBusy(false);
    if (sent.ok) setOpen(false);
    if (sent.ok || sent.stale) router.refresh();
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
          setValues(valuesOf(team, mine));
          setProblems({});
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {team ? <Button variant="outline" size="sm">Edit<span className="sr-only"> {team.name}</span></Button> : <Button>Add a team</Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{team ? `Edit ${team.name}` : "Add a team"}</DialogTitle>
          <DialogDescription>{team ? "Its fellows see this on their dashboard." : `It's for ${TERM_LABELS[term].toLowerCase()}. You add its fellows after this. Its track can't be changed later.`}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
          {field("name", "Name", (props) => <Input {...props} value={values.name} onChange={(event) => set({ name: event.target.value })} />)}
          {!team &&
            field("track", "Track", (props) => (
              <Select value={values.track} onValueChange={(track) => set({ track: track as TrackName })} disabled={busy}>
                <SelectTrigger {...props} className="w-full"><SelectValue placeholder="Choose a track" /></SelectTrigger>
                <SelectContent>{mine.map((track) => <SelectItem key={track} value={track}>{TRACK_LABELS[track]}</SelectItem>)}</SelectContent>
              </Select>
            ))}
          {field("sectionId", "Section", (props) => (
            <Select value={values.sectionId} onValueChange={(sectionId) => set({ sectionId })} disabled={busy}>
              <SelectTrigger {...props} className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SECTION}>No section</SelectItem>
                {sections.map((section) => <SelectItem key={section.id} value={section.id}>{section.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ))}
          {field("project", "Project, in a few words", (props) => <Input {...props} value={values.project} onChange={(event) => set({ project: event.target.value })} />)}
          {field("projectUrl", "Link to the project, if there is one", (props) => <Input {...props} type="url" placeholder="https://" value={values.projectUrl} onChange={(event) => set({ projectUrl: event.target.value })} />)}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
