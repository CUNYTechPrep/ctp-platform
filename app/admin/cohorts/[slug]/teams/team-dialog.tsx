"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TRACK_LABELS, type TrackName } from "@/lib/permissions";
import { TERM_LABELS } from "@/lib/semesters";
import type { Picked, StaffTeamFrom } from "@/lib/pitches/rules";
import type { TeamRow, TeamsPage } from "@/lib/teams/service";
import { hasProject, NO_PROJECT_HAS, PARTNER_SEES, PUBLIC_SEES, teamSchema, toRepoLabels, toRepoUrl, UNASSIGNED } from "@/lib/teams/teams";

import { sendTeamChange } from "../../send";

const NO_SECTION = "none";
const NOTHING = "none";
type Values = { /** Undefined until they pick something else. */ madeFor?: Picked | null; name: string; track: TrackName | ""; sectionId: string; noProject: boolean; project: string; projectUrl: string; repoUrl: string; repoLabels: string; plansHere: boolean; brainstorms: boolean; partners: string[] };
const valuesOf = (team: TeamRow | null, mine: TrackName[]): Values => ({ plansHere: team?.plansHere ?? true, brainstorms: team?.brainstorms ?? false, name: team?.name ?? "", track: team?.track ?? (mine.length === 1 ? mine[0]! : ""), sectionId: team?.section?.id ?? NO_SECTION, noProject: team?.noProject ?? false, project: team?.project ?? "", projectUrl: team?.projectUrl ?? "", repoUrl: team?.repoUrl ?? "", repoLabels: team?.repoLabels.join(", ") ?? "", partners: team?.partners.map(({ id }) => id) ?? [] });
/** A new team's form starts with what it was drafted for, until someone saved it once. Nothing of it counts before someone presses Save. */
const startsWith = (team: TeamRow | null) => (team?.from?.fresh && !team.noProject && !hasProject(team) ? team.from : null);
/** The boxes that are empty, filled in with what a choice says. */
function filledIn(values: Values, from: Omit<StaffTeamFrom, "fresh">, partners: TeamsPage["partners"]): Values {
  const linked = values.partners.length > 0 ? values.partners : from.partners.filter((id) => partners.some((partner) => partner.id === id));
  // A label goes with its own repo.
  const sameRepo = values.repoUrl === "" || repoIn(values.repoUrl) === repoIn(from.repoUrl);
  return {
    ...values, name: values.name || from.title.slice(0, 60).trim(), project: values.project || from.title, repoUrl: values.repoUrl || from.repoUrl, repoLabels: values.repoLabels || (sameRepo ? from.repoLabels.join(", ") : ""), partners: linked,
    // A partner's team has its own ways, like when someone picks the first one.
    plansHere: values.plansHere && (values.partners.length > 0 || linked.length === 0),
  };
}
/** The form right before a pick filled in some boxes, and right after. */
type Filled = { before: Values; after: Values };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Takes back what a pick filled in, as far as nobody changed it since. What the team had, and what staff typed, stays. */
function without(values: Values, { before, after }: Filled): Values {
  const back = <Key extends "name" | "project" | "repoUrl" | "repoLabels" | "partners" | "plansHere">(key: Key): Values[Key] => (same(values[key], after[key]) ? before[key] : values[key]);
  // Planning went along with the partners, so it only goes back with them.
  const plansHere = same(values.partners, after.partners) ? back("plansHere") : values.plansHere;
  return { ...values, name: back("name"), project: back("project"), repoUrl: back("repoUrl"), repoLabels: back("repoLabels"), partners: back("partners"), plansHere };
}
function startOf(team: TeamRow | null, mine: TrackName[], partners: TeamsPage["partners"]): Values {
  const [values, from] = [valuesOf(team, mine), startsWith(team)];
  return from ? filledIn(values, from, partners) : values;
}
const filledAtStart = (team: TeamRow | null, mine: TrackName[], partners: TeamsPage["partners"]): Filled | null => (startsWith(team) ? { before: valuesOf(team, mine), after: startOf(team, mine, partners) } : null);

const repoIn = (address: string) => address.trim().replace(/(\.git)?\/?$/i, "").toLowerCase();

/** Adds a team, or with one changes it. */
export function TeamDialog({ page: { cohort, term, sections, mine, partners, teams, choices = [] }, team }: { page: TeamsPage; team: TeamRow | null }) {
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [values, setValues] = useState(() => startOf(team, mine, partners));
  const [filled, setFilled] = useState(() => filledAtStart(team, mine, partners));
  /** What's on the list of its section, or on every list of the track. */
  const offered = choices.filter(({ track, sectionId }) => track === values.track && (values.sectionId === NO_SECTION || sectionId === values.sectionId));
  const madeFor = values.madeFor === undefined ? (team?.noProject ? null : (team?.from?.key ?? null)) : values.madeFor;
  const from = madeFor === null ? undefined : madeFor === team?.from?.key ? team.from : choices.find(({ key }) => key === madeFor);
  /** It can be off the list since, and then it's only here for this team. */
  const options = [...[team?.from, from].filter((one, index, all) => one !== undefined && !offered.some(({ key }) => key === one.key) && all.findIndex((other) => other?.key === one.key) === index), ...offered].flatMap((one) => one ?? []);
  /** The boxes have what a choice says, and nobody saved them. */
  const prefilled = startsWith(team) !== null || Boolean(values.madeFor);
  const pickFor = (key: string) => {
    const picked = options.find((one) => one.key === key);
    const before = filled ? without(values, filled) : values;
    const after = picked ? filledIn(before, picked, partners) : before;
    setFilled(picked ? { before, after } : null);
    set({ ...after, madeFor: picked?.key ?? null });
  };
  /** Another track has other choices, so what the first one filled in goes too. */
  const changeTrack = (track: TrackName) => {
    set({ ...(filled && without(values, filled)), track, madeFor: undefined });
    setFilled(null);
  };
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const repo = repoIn(values.repoUrl);
  const isShared = repo !== "" && (values.repoLabels.trim() !== "" || teams.some((one) => one.id !== team?.id && one.repoUrl !== null && repoIn(one.repoUrl) === repo));
  const set = (change: Partial<Values>) => setValues((now) => ({ ...now, ...change }));

  /** A partner has its own ways, so the first one turns planning here off. Whoever saves sees it, and can turn it on again. */
  const pick = (partner: string, on: boolean) => set({ partners: on ? [...values.partners, partner] : values.partners.filter((one) => one !== partner), ...(on && values.partners.length === 0 && { plansHere: false }) });

  /** Why it can't have the Planning board, or null. */
  const noBrainstorm = values.noProject ? "Only a team with a project can have it." : values.partners.length > 0 ? "A team with an EPL partner can't have it." : !values.plansHere ? "Only a team that plans on the platform can have it." : null;

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = teamSchema.safeParse({
      ...values,
      brainstorms: values.brainstorms && noBrainstorm === null,
      ...(values.noProject
        ? { madeFor: undefined, project: "", projectUrl: "", repoUrl: "", repoLabels: [], partners: [] }
        : { projectUrl: values.projectUrl.trim(), repoUrl: toRepoUrl(values.repoUrl), repoLabels: toRepoLabels(values.repoLabels) }),
      sectionId: values.sectionId === NO_SECTION ? null : values.sectionId, id: team?.id ?? null, cohortId: cohort.id, term,
    });
    if (!parsed.success) return setProblems(Object.fromEntries(parsed.error.issues.map(({ path, message }) => [String(path[0]), message]).reverse()));
    setProblems({});
    setBusy(true);
    const sent = await sendTeamChange("", parsed.data, team ? "The team was saved" : `${parsed.data.name || "The team"} was added`);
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
          setValues(startOf(team, mine, partners));
          setFilled(filledAtStart(team, mine, partners));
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
          {field("name", "Name", (props) => <Input {...props} value={values.name} placeholder={values.noProject ? UNASSIGNED : undefined} onChange={(event) => set({ name: event.target.value })} />)}
          {!team &&
            field("track", "Track", (props) => (
              <Select value={values.track} onValueChange={(track) => changeTrack(track as TrackName)} disabled={busy}>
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
          <div className="flex items-start gap-2">
            <Checkbox id={`${id}-noProject`} checked={values.noProject} onCheckedChange={(on) => set({ noProject: on === true })} disabled={busy} aria-describedby={`${id}-noProject-note`} className="mt-0.5" />
            <div className="grid gap-1">
              <Label htmlFor={`${id}-noProject`}>It has no project</Label>
              <p id={`${id}-noProject-note`} className="text-sm text-muted-foreground">
                For fellows who do interview prep instead. It has {NO_PROJECT_HAS}. Without a name it&apos;s called {UNASSIGNED}.
                {team && !team.noProject && values.noProject && " Saving this takes its project, its links and its EPL partners off."}
                {team && values.noProject && (team.keys?.length ?? 0) > 0 && " It keeps the CTP keys it has, and can't get new ones."}
              </p>
            </div>
          </div>
          {!values.noProject && (
            <>
              {options.length > 0 && (
                <div className="grid gap-2">
                  {field("madeFor", "What it's for", (props) => (
                    <Select value={madeFor ?? NOTHING} onValueChange={pickFor} disabled={busy}>
                      <SelectTrigger {...props} className="w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NOTHING}>Nothing on the list</SelectItem>
                        {options.map(({ key, title, by }) => <SelectItem key={key} value={key}>{by ? `${title}, pitched by ${by}` : title}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ))}
                  <p className="text-sm text-muted-foreground">A pitch, or a choice of the section&apos;s voting list. Its fellows read it on their team&apos;s page.</p>
                </div>
              )}
              {from && (
                <div className="grid gap-1 rounded-lg bg-muted p-3 text-sm">
                  <p className="wrap-anywhere"><span className="font-medium">{from.title}</span>{from.by && `, pitched by ${from.by}`}</p>
                  {(from.pitch?.problem ?? from.about) && <p className="line-clamp-6 whitespace-pre-line wrap-anywhere">{from.pitch?.problem ?? from.about}</p>}
                  {prefilled && <p>What it says is filled in below. Nothing is saved until you press Save.</p>}
                </div>
              )}
              <div className="grid gap-2">
                {field("project", "Project, in a few words", (props) => <Input {...props} value={values.project} onChange={(event) => set({ project: event.target.value })} />)}
                <p className="text-sm text-muted-foreground">Say in a sentence what it does and for whom. This is what the public page says about it.</p>
              </div>
              {field("projectUrl", "Link to the project, if there is one", (props) => <Input {...props} type="url" placeholder="https://" value={values.projectUrl} onChange={(event) => set({ projectUrl: event.target.value })} />)}
              <div className="grid gap-2">
                {field("repoUrl", "GitHub repo, if there is one", (props) => <Input {...props} type="url" placeholder="https://github.com/owner/name" value={values.repoUrl} onChange={(event) => set({ repoUrl: event.target.value })} />)}
                <p className="text-sm text-muted-foreground">A private repo stays private. Only people GitHub lets in can open it, but its address is on the public page.</p>
              </div>
              <div className="grid gap-2">
                {field("repoLabels", "Its labels, if teams share that repo", (props) => <Input {...props} placeholder="module: admin" value={values.repoLabels} onChange={(event) => set({ repoLabels: event.target.value })} />)}
                <p className="text-sm text-muted-foreground">Only issues with one of these count for its milestone badges. Put a comma between two.</p>
              </div>
              <p className="text-sm text-muted-foreground">The project has a public page. Anyone with its link sees {PUBLIC_SEES}.</p>
              <fieldset className="grid gap-2" aria-describedby={`${id}-sees`} disabled={busy}>
                <legend className="mb-2 text-sm font-medium">EPL partners who see it</legend>
                {partners.map((partner) => (
                  <div key={partner.id} className="flex items-center gap-2">
                    <Checkbox id={`${id}-${partner.id}`} checked={values.partners.includes(partner.id)} onCheckedChange={(on) => pick(partner.id, on === true)} />
                    <Label htmlFor={`${id}-${partner.id}`} className="font-normal">{partner.name}</Label>
                  </div>
                ))}
                <p id={`${id}-sees`} className="text-sm text-muted-foreground">{partners.length === 0 ? "No EPL partner works with this cohort. Someone who manages cohorts adds them on the cohort's page." : `They see ${PARTNER_SEES}, until the cohort is over. No homework, AI use, emails or private profiles. It doesn't change who owns a key or a backend. The platform keeps nothing from GitHub about a partner's repo, so what it has from this team's repo is deleted.`}</p>
                <div role="status">
                  {isShared && values.partners.length > 0 && (
                    <p className="rounded-lg bg-muted p-3 text-sm">
                      Other teams share this repo. With an EPL partner on this team, the platform keeps nothing from GitHub about it, for every team that shares it. What&apos;s there now goes too, like their plans and what counts for role badges.
                    </p>
                  )}
                </div>
                {problems.partners && <p className="text-sm text-destructive">{problems.partners}</p>}
              </fieldset>
              <div className="grid gap-2">
                <div className="flex items-center gap-2">
                  <Checkbox id={`${id}-plans`} aria-describedby={`${id}-plans-hint`} checked={values.plansHere} onCheckedChange={(on) => set({ plansHere: on === true })} disabled={busy} />
                  <Label htmlFor={`${id}-plans`} className="font-normal">It plans on the platform</Label>
                </div>
                <p id={`${id}-plans-hint`} role="status" className="text-sm text-muted-foreground">
                  {values.plansHere ? (values.partners.length > 0 ? "It has a sprint page here, with a goal, roles, standup notes and a retro. Nothing on it is from GitHub, so it has no milestones and no Backlog. Turn it off again whenever the partner wants, and nothing is deleted." : "It has a sprint page here, with roles, standup notes and a North Star.") : `${values.partners.length > 0 ? "A partner's team has its own ways, so this is off. Turn it on if this one plans here." : "It has no sprint page, roles or standup notes here."} What it wrote before is kept, and nobody is asked for it.`}
                </p>
              </div>
              <div className="grid gap-2">
                <div className="flex items-center gap-2">
                  <Checkbox id={`${id}-brainstorm`} aria-describedby={`${id}-brainstorm-hint`} checked={values.brainstorms && noBrainstorm === null} onCheckedChange={(on) => set({ brainstorms: on === true })} disabled={busy || noBrainstorm !== null} />
                  <Label htmlFor={`${id}-brainstorm`} className="font-normal">It has the Planning board</Label>
                </div>
                <p id={`${id}-brainstorm-hint`} className="text-sm text-muted-foreground">{noBrainstorm ?? "Its fellows have a Planning tab on their team's page, with a board to work out new features with the AI, up to 100 answers a day for the team. The AI also reads what they write on cards, up to 100 times a day, to see whether someone may be in danger. CTP pays for both."}</p>
              </div>
            </>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
