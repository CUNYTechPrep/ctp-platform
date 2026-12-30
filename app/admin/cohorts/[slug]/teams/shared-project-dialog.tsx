"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRACK_LABELS } from "@/lib/permissions";
import type { TeamsPage } from "@/lib/teams/service";
import { KIND_ABOUT, KIND_NAMES, LINK_KINDS, OTHER_PARTNERS, samePartners, SHARED_KEEPS, SHARED_SEES, sharedProjectSchema } from "@/lib/teams/shared";

import { sendTeamChange } from "../../send";

type Shared = TeamsPage["shared"][number];
type Values = { kind: Shared["kind"]; name: string; about: string; teams: string[] };
const valuesOf = (project: Shared | null): Values => ({ kind: project?.kind ?? "APP", name: project?.name ?? "", about: project?.about ?? "", teams: project?.teams.map(({ id }) => id) ?? [] });

/** Connects teams that build one app or help each other, or with `project` changes that. It says what they'll see of each other before anything is saved. */
export function SharedProjectDialog({ page: { cohort, term, teams, shared, connects }, project }: { page: TeamsPage; project: Shared | null }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [was, setWas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState(() => valuesOf(project));
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));
  /** A team is in one app at most, and can help as many as it likes. */
  const elsewhere = (teamId: string) => (values.kind === "HELP" ? undefined : shared.find((one) => one.kind === "APP" && one.id !== project?.id && one.teams.some((team) => team.id === teamId))?.name);
  const offered = teams.filter(({ track, noProject }) => !noProject && connects.includes(track));
  // One that's ticked and isn't offered anymore can't be unticked, so it isn't sent.
  const picked = offered.filter((team) => values.teams.includes(team.id));
  const tracks = new Set(offered.map(({ track }) => track));

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = sharedProjectSchema.safeParse({ ...values, teams: picked.map((team) => team.id), id: project?.id ?? null, ...(project && { was }), cohortId: cohort.id, term });
    const wrong = parsed.success ? {} : Object.fromEntries(parsed.error.issues.map(({ path, message }) => [String(path[0]), message]).reverse());
    if (!wrong.teams && !samePartners(picked.map(({ name, partners }) => ({ name, partners: partners.map((partner) => partner.id) })))) wrong.teams = OTHER_PARTNERS;
    setProblems(wrong);
    if (!parsed.success || wrong.teams) return;
    setBusy(true);
    const sent = await sendTeamChange("/shared", parsed.data, project ? `${parsed.data.name} was saved` : `The teams of ${parsed.data.name} are connected`);
    setBusy(false);
    if (sent.ok) setOpen(false);
    if (sent.ok || sent.stale) router.refresh();
  }

  const problem = (name: string) => problems[name] && <p id={`${id}-${name}-problem`} className="text-sm text-destructive">{problems[name]}</p>;
  const field = (name: "name" | "about", label: string) => (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      <Input id={`${id}-${name}`} value={values[name]} onChange={(event) => set({ [name]: event.target.value })} aria-invalid={Boolean(problems[name])} aria-describedby={problems[name] ? `${id}-${name}-problem` : undefined} disabled={busy} />
      {problem(name)}
    </div>
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (next) {
          setValues(valuesOf(project));
          setWas(valuesOf(project).teams);
          setProblems({});
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        {project ? <Button variant="outline" size="sm">Edit<span className="sr-only"> {project.name}</span></Button> : <Button variant="outline">Connect teams</Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{project ? `Edit ${project.name}` : "Connect teams"}</DialogTitle>
          <DialogDescription>They don&apos;t need to share a repo. Teams that help each other can be called Review buddies, for example.</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void save(event)} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-kind`}>What connects them</Label>
            <Select value={values.kind} onValueChange={(kind) => set({ kind: kind as Values["kind"] })} disabled={busy}>
              <SelectTrigger id={`${id}-kind`} className="w-full" aria-describedby={`${id}-kind-about`}><SelectValue /></SelectTrigger>
              <SelectContent>{LINK_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{KIND_NAMES[kind]}</SelectItem>)}</SelectContent>
            </Select>
            <p id={`${id}-kind-about`} className="text-sm text-muted-foreground">{KIND_ABOUT[values.kind]}</p>
          </div>
          {field("name", "Name")}
          {field("about", values.kind === "APP" ? "What they build, in one line" : "How they help each other, in one line")}
          <fieldset className="grid gap-2" aria-describedby={problems.teams ? `${id}-teams-problem` : undefined} disabled={busy}>
            <legend className="mb-2 text-sm font-medium">Teams</legend>
            {offered.map((team) => {
              const other = elsewhere(team.id);
              const about = [...(tracks.size > 1 ? [TRACK_LABELS[team.track]] : []), ...(team.partners.length > 0 ? [`EPL: ${team.partners.map(({ name }) => name).join(", ")}`] : []), ...(other ? [`in ${other} already`] : [])];
              return (
                <div key={team.id} className="flex items-start gap-2">
                  <Checkbox id={`${id}-${team.id}`} className="mt-0.5" disabled={Boolean(other) && !values.teams.includes(team.id)} checked={values.teams.includes(team.id)} onCheckedChange={(on) => set({ teams: on === true ? [...values.teams, team.id] : values.teams.filter((one) => one !== team.id) })} />
                  <Label htmlFor={`${id}-${team.id}`} className="block min-w-0 leading-snug font-normal break-words">{team.name}{about.length > 0 && <>{" "}<span className="text-muted-foreground">({about.join(", ")})</span></>}</Label>
                </div>
              );
            })}
            {problem("teams")}
          </fieldset>
          <div className="grid gap-1 rounded-lg border border-border p-3 text-sm">
            <p className="font-medium">What these teams will see of each other</p>
            <p>{SHARED_SEES[values.kind][0]!.toUpperCase() + SHARED_SEES[values.kind].slice(1)}. {SHARED_KEEPS[values.kind]}</p>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
