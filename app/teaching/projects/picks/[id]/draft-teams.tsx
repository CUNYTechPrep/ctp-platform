"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { HelpIcon } from "@/components/ctp/help-icon";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { draftTeams, type Draft, type InTheWay } from "@/lib/pitches/draft";
import { placeInWords, PREP, type DraftOption, type PersonsPicks, type Picked, type PicksPage } from "@/lib/pitches/rules";
import { MOST_PEOPLE, sizesSchema } from "@/lib/pitches/sizes";

const people = (count: number) => (count === 1 ? "1 person" : `${count} people`);
const list = (names: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(names);
const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const sizeInWords = ({ sizes: { min, max }, key }: DraftOption) => (key === PREP.key && min === 1 && max === MOST_PEOPLE ? "any number of people" : min === max ? people(min) : `${min} to ${max} people`);

/** `wrong` is null when it's saved. Without an answer, or signed out, there's nothing newer to show, and asking for it would replace the page and the draft on it. */
async function post(url: string, body: object): Promise<{ wrong: string | null; newer: boolean }> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (response?.ok) return { wrong: null, newer: true };
  const answer = (await response?.json().catch(() => null)) as { message?: string } | null | undefined;
  return { wrong: response ? (answer?.message ?? "That wasn't saved. Try again in a moment.") : "The platform can't be reached right now. The draft is still here, so try again in a moment.", newer: response?.status === 404 || response?.status === 409 };
}

/** Who can be drafted: whoever ranked something or has their own project, and isn't on a team yet. */
export const canBeDrafted = ({ teams, theirs, vote }: PersonsPicks) => teams.length === 0 && (theirs || vote !== null);

/** The team that was put together for this choice, also when it has another name by now. Otherwise one with its name. None when two choices would have the same name, because it can be either one's. */
function teamThere(option: DraftOption, { options, teams }: PicksPage): string {
  const prep = option.key === PREP.key;
  const its = teams.filter((team) => team.for === option.key && !team.noProject);
  if (its.length > 0) return its.length === 1 ? its[0]!.id : "";
  const nameOf = ({ title }: DraftOption) => title.slice(0, 60).trim().toLowerCase();
  if (!prep && options.filter((one) => one.key !== PREP.key && nameOf(one) === nameOf(option)).length > 1) return "";
  return teams.find((team) => !team.for && team.noProject === prep && (prep || team.name.toLowerCase() === nameOf(option)))?.id ?? "";
}

const moveId = (userId: string) => `move-${userId}`;
type Shown = { /** Of the page that it goes by. */ asOf: string; places: Map<string, Picked | null>; inTheWay: InTheWay | null };

/** Works out teams from the rankings. Nothing leaves this page before they press Save. */
export function DraftTeams({ page }: { page: PicksPage }) {
  const { section, options, teams, people: everyone, teamsHref } = page;
  const router = useRouter();
  const [draft, setDraft] = useState<Shown | null>(null);
  const [none, setNone] = useState<InTheWay | null>(null);
  /** Whoever staff keep somewhere, also in the next draft. */
  const [kept, setKept] = useState<ReadonlyMap<string, Picked>>(new Map());
  /** Another team than the one we'd pick. Empty is a new one. */
  const [onto, setOnto] = useState<ReadonlyMap<Picked, string>>(new Map());
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** Whether what they saved made a team that needs a project. One for interview prep has none, and one that was there has its own. */
  const [needsProject, setNeedsProject] = useState(false);
  /** Who went where. They can see it. */
  const [moved, setMoved] = useState<string | null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const saved = useRef<HTMLParagraphElement>(null);
  // The question and its button are gone by then, so the focus goes to what it says.
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => saved.current?.focus(), 50);
    return () => window.clearTimeout(timer);
  }, [said]);
  useAskBeforeLeaving(() => draft !== null, "This draft isn't saved. Leave anyway?");

  const drafted = everyone.filter(canBeDrafted);
  const nothing = everyone.filter(({ teams: on, theirs, vote }) => on.length === 0 && !theirs && !vote);
  const placed = everyone.filter(({ teams: on }) => on.length > 0);
  const teamOf = (option: DraftOption) => onto.get(option.key) ?? teamThere(option, page);
  const already = (option: DraftOption) => teams.find(({ id }) => id === teamOf(option))?.members ?? 0;
  const titleOf = (key: Picked) => options.find((option) => option.key === key)?.title ?? "";
  /** Only a choice that's on the list now. One can go while the draft is open. */
  const still = (key: Picked | null | undefined) => (options.some((option) => option.key === key) ? (key ?? null) : null);
  const placeOf = (userId: string) => still(draft?.places.get(userId));

  function run(keep = kept) {
    setProblem(null);
    setSaid(null);
    const answer: Draft = draftTeams(
      drafted.map(({ userId, picks, vote, theirs }) => ({ id: userId, picks: picks.map((pick) => (pick && pick.off === null ? pick.key : null)), needsProject: theirs || vote?.credit === "YES", kept: still(keep.get(userId)) ?? undefined })),
      options.map((option) => ({ key: option.key, ...option.sizes, owner: option.owner, alone: option.alone, already: already(option) })),
      section.id,
    );
    setNone(answer.ok ? null : answer.inTheWay);
    setDraft(answer.ok ? { asOf: page.asOf, places: answer.places, inTheWay: answer.inTheWay } : null);
    window.setTimeout(() => result.current?.focus());
  }
  function keep(userId: string, key: Picked | null) {
    const next = new Map(kept);
    if (key === null) next.delete(userId);
    else next.set(userId, key);
    setKept(next);
  }
  function move(userId: string, key: Picked) {
    setDraft((before) => before && { ...before, places: new Map(before.places).set(userId, key) });
    keep(userId, key);
    setMoved(`${everyone.find((person) => person.userId === userId)?.name} moved to ${titleOf(key)}.`);
    // They're in another card now, so the button that had the focus is gone.
    window.setTimeout(() => document.getElementById(moveId(userId))?.focus());
  }
  async function save(): Promise<boolean> {
    if (!draft) return true;
    const groups = options.flatMap((option) => {
      const ids = drafted.filter(({ userId }) => placeOf(userId) === option.key).map(({ userId }) => userId);
      return ids.length > 0 ? [{ key: option.key, teamId: teamOf(option) || null, people: ids }] : [];
    });
    const count = groups.reduce((sum, group) => sum + group.people.length, 0);
    const { wrong, newer } = await post("/api/admin/teams/draft", { sectionId: section.id, asOf: draft.asOf, groups });
    setProblem(wrong);
    if (!wrong) {
      setDraft(null);
      setKept(new Map());
      setOnto(new Map());
      setNeedsProject(groups.some(({ key, teamId }) => key !== PREP.key && teamId === null));
      setSaid(`Saved. ${upper(people(count))} ${count === 1 ? "has" : "have"} a team now, and can see it.`);
    }
    if (newer) router.refresh();
    return true;
  }

  const at = (key: Picked | null) => (draft ? drafted.filter(({ userId }) => placeOf(userId) === key) : []);
  const running = options.filter(({ key }) => at(key).length > 0);
  const closed = options.filter((option) => option.sizes.min > 1 && !running.includes(option) && already(option) === 0 && drafted.some(({ picks }) => picks.some((pick) => pick?.key === option.key)));
  const without = at(null);
  const rankOf = (person: PersonsPicks) => {
    const place = person.picks.findIndex((pick) => pick !== null && pick.key === placeOf(person.userId));
    return place === -1 ? null : place;
  };
  const inPlaces = drafted.filter((person) => placeOf(person.userId) !== null);
  const unranked = inPlaces.filter((person) => rankOf(person) === null);
  const counts = Array.from({ length: Math.max(0, ...inPlaces.map((person) => (rankOf(person) ?? -1) + 1)) }, (_, place) => inPlaces.filter((person) => rankOf(person) === place).length);
  /** Two choices can go onto one team that's there, so its size counts whoever this draft puts on it from another choice. */
  const alsoOnto = (option: DraftOption) => (teamOf(option) ? running.filter((other) => other !== option && teamOf(other) === teamOf(option)).reduce((sum, { key }) => sum + at(key).length, 0) : 0);
  const sizeOf = (option: DraftOption) => at(option.key).length + already(option) + alsoOnto(option);
  const teamCount = new Set(running.map((option) => teamOf(option) || option.key)).size;
  const [tooSmall, tooBig] = [running.filter((option) => sizeOf(option) < option.sizes.min), running.filter((option) => sizeOf(option) > option.sizes.max)];
  const chosen = drafted.length > 0 ? `Draft teams for ${people(drafted.length)}` : "Draft teams";

  return (
    <section aria-labelledby="draft" className="grid gap-4">
      <div className="flex items-center gap-1">
        <h2 id="draft" className="font-heading text-xl font-semibold">
          Draft teams
        </h2>
        <HelpIcon about="drafting teams" />
      </div>
      <p>The platform works out teams from what everyone ranked, with as many people as high on their lists as it can. Fellows see nothing until you save.</p>
      <SizesForm sectionId={section.id} options={options} />
      {(nothing.length > 0 || placed.length > 0) && (
        <ul className="grid list-disc gap-1 pl-5 text-sm">
          {nothing.length > 0 && <li>Not in a draft, because they ranked nothing: {list(nothing.map(({ name }) => name))}. Put them on a team yourself.</li>}
          {placed.length > 0 && <li>{upper(people(placed.length))} on a team already {placed.length === 1 ? "stays" : "stay"} there.</li>}
        </ul>
      )}
      <Button className="w-fit" variant={draft ? "outline" : "default"} disabled={drafted.length === 0} onClick={() => run()}>
        {draft ? "Draft again" : chosen}
      </Button>
      {drafted.length === 0 && <p className="text-sm text-muted-foreground">There&apos;s nobody to draft right now.</p>}
      <p ref={saved} tabIndex={-1} role="status" className={said ? "font-medium outline-none" : "sr-only"}>
        {said}
      </p>
      {said && (
        <p>
          {needsProject && "Next, give each new team its project and repo. "}
          <Link href={teamsHref} className="font-medium text-link underline underline-offset-4">Go to the Teams page</Link>
        </p>
      )}
      <p role="status" className="sr-only">
        {moved}
      </p>
      {none && (
        <div className="grid gap-2">
          <h3 ref={result} tabIndex={-1} className="font-medium outline-none">
            No draft fits
          </h3>
          <Way way={none} titleOf={titleOf} stuck />
        </div>
      )}
      {draft && (
        <div className="grid gap-5">
          <div className="grid gap-2">
            <h3 ref={result} tabIndex={-1} className="font-medium outline-none">
              The draft
            </h3>
            <ul aria-label="Who got what" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {counts.map((count, place) => count > 0 && <li key={place}>{`${upper(placeInWords(place + 1))} choice: ${count}`}</li>)}
              {unranked.length > 0 && <li>{`None of theirs: ${unranked.length}`}</li>}
              {without.length > 0 && <li>{`No place: ${without.length}`}</li>}
            </ul>
            {without.length > 0 && draft.inTheWay && <Way way={draft.inTheWay} titleOf={titleOf} />}
            {closed.length > 0 && <p className="text-sm">Not running, because too few people would be on it: {list(closed.map(({ title }) => title))}.</p>}
          </div>
          {[...running.map((option) => ({ option, members: at(option.key) })), ...(without.length > 0 ? [{ option: null, members: without }] : [])].map(({ option, members }) => (
            <Group
              key={option?.key ?? "none"}
              option={option}
              members={members}
              there={option ? already(option) : 0}
              also={option ? alsoOnto(option) : 0}
              teamId={option ? teamOf(option) : ""}
              page={page}
              kept={kept}
              rankOf={rankOf}
              onTeam={(id) => option && setOnto(new Map(onto).set(option.key, id))}
              onMove={move}
              onKeep={(userId, yes) => keep(userId, yes && option ? option.key : null)}
            />
          ))}
          <div className="grid justify-items-start gap-2">
            {inPlaces.length > 0 && (
              <AskFirst
                name={section.name}
                title={`Put ${people(inPlaces.length)} on ${teamCount === 1 ? "a team" : `${teamCount} teams`}?`}
                body={
                  <>
                    {tooSmall.map((option) => <p key={option.key} className="wrap-anywhere"><span className="font-medium">{option.title} is under its smallest size.</span> It has {people(sizeOf(option))}, and it takes {sizeInWords(option)}.</p>)}
                    {tooBig.map((option) => <p key={option.key} className="wrap-anywhere"><span className="font-medium">{option.title} is over its largest size.</span> It has {people(sizeOf(option))}, and it takes {sizeInWords(option)}.</p>)}
                    <p>They see their team as soon as you save.{without.length > 0 && ` ${upper(people(without.length))} without a place ${without.length === 1 ? "stays" : "stay"} without a team.`}</p>
                  </>
                }
                doIt="Save these teams"
                doing="Saving…"
                keep="Not yet"
                quiet
                trigger={<Button>Save these teams</Button>}
                onYes={save}
              />
            )}
            <p className="text-sm text-muted-foreground">This draft is only on this page. It&apos;s gone when you leave.</p>
          </div>
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </section>
  );
}

const WAYS: Record<InTheWay["rule"], string> = {
  smallest: "The smallest sizes are in the way",
  largest: "The largest sizes are in the way",
  credit: "Class credit is in the way: they need a project, and there's no room on one",
  other: "There's nothing on the list that they could be on. Add a choice, or put them on a team yourself",
};
function Way({ way: { rule, keys }, titleOf, stuck = false }: { way: InTheWay; titleOf: (key: Picked) => string; /** There's no draft at all. */ stuck?: boolean }) {
  const names = list(keys.map(titleOf));
  return (
    <p className="flex items-start gap-2 rounded-lg border border-border bg-muted px-4 py-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">
        {stuck ? `${names} ${keys.length === 1 ? "has" : "have"} to run, because someone is always on it or you kept them there, and there aren't enough people for the smallest size. Make that smaller.` : `${WAYS[rule]}${names && `: ${names}`}.`}
      </span>
    </p>
  );
}

function Group({ option, members, there, also, teamId, page, kept, rankOf, onTeam, onMove, onKeep }: { /** Null for whoever has no place. */ option: DraftOption | null; members: PersonsPicks[]; /** How many are on its team already. */ there: number; /** How many this draft puts on that team from another choice. */ also: number; teamId: string; page: PicksPage; kept: ReadonlyMap<string, Picked>; rankOf: (person: PersonsPicks) => number | null; onTeam: (id: string) => void; onMove: (userId: string, key: Picked) => void; onKeep: (userId: string, yes: boolean) => void }) {
  const id = useId();
  const prep = option?.key === PREP.key;
  const fits = page.teams.filter((team) => team.noProject === prep);
  const size = members.length + there + also;
  return (
    <div role="group" aria-labelledby={id} className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h4 id={id} className="font-medium wrap-anywhere">
          {option ? option.title : "No place"}
        </h4>
        {option && (
          <p className="text-sm text-muted-foreground">
            {option.by && `Pitched by ${option.by}. `}
            {people(size)}
            {there > 0 && `, ${there} of them there already`}
            {also > 0 && `, ${also} of them from another choice`}. It takes {sizeInWords(option)}.
          </p>
        )}
        {option && size > option.sizes.max && <p className="text-sm font-medium">That&apos;s more than its largest size.</p>}
        {option && size < option.sizes.min && <p className="text-sm font-medium">That&apos;s fewer than its smallest size.</p>}
      </div>
      {option && fits.length > 0 && (
        <div className="grid max-w-sm gap-1.5">
          <Label htmlFor={`${id}-team`}>
            Team<span className="sr-only"> for {option.title}</span>
          </Label>
          <Select value={teamId || "new"} onValueChange={(value) => onTeam(value === "new" ? "" : value)}>
            <SelectTrigger id={`${id}-team`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new">A new team</SelectItem>
              {fits.map((team) => (
                <SelectItem key={team.id} value={team.id}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <ul className="divide-y divide-border">
        {members.map((person) => {
          const place = rankOf(person);
          const isKept = option !== null && kept.get(person.userId) === option.key;
          const credit = person.vote?.credit;
          return (
            <li key={person.userId} className="grid min-w-0 gap-2 py-3 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <p className="wrap-anywhere">{person.name}</p>
                <p className="text-sm text-muted-foreground">{!option ? "No choice of theirs has room" : person.theirs && option.owner === person.userId ? "Their own pitch, for class credit" : place === null ? "They didn't rank this" : `Their ${placeInWords(place + 1)} choice`}</p>
                {prep && (credit === "YES" || credit === "NOT_SURE") && (
                  <p className="flex items-start gap-1.5 text-sm font-medium">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> {credit === "YES" ? "They need class credit, and this is no project" : "They aren't sure about class credit, and this is no project"}
                  </p>
                )}
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3">
                {option && (
                  <span className="flex items-center gap-2 text-sm">
                    <Checkbox id={`${id}-${person.userId}-keep`} checked={isKept} onCheckedChange={(on) => onKeep(person.userId, on === true)} />
                    <Label htmlFor={`${id}-${person.userId}-keep`}>
                      Keep<span className="sr-only"> {person.name}</span> here
                    </Label>
                  </span>
                )}
                <Select value="" onValueChange={(key) => onMove(person.userId, key as Picked)}>
                  <SelectTrigger id={moveId(person.userId)} className="w-36" aria-label={`Move ${person.name} to`}>
                    <SelectValue placeholder="Move to" />
                  </SelectTrigger>
                  <SelectContent>
                    {page.options.filter(({ key }) => key !== option?.key).map(({ key, title }) => (
                      <SelectItem key={key} value={key}>
                        {title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Boxes = Record<string, { min: string; max: string }>;
const boxesOf = (options: DraftOption[]): Boxes => Object.fromEntries(options.map(({ key, sizes }) => [key, { min: String(sizes.min), max: String(sizes.max) }]));

/** The smallest and the largest team for each choice. */
function SizesForm({ sectionId, options }: { sectionId: string; options: DraftOption[] }) {
  const id = useId();
  const router = useRouter();
  /** Only what they typed, so a new choice on the list shows with its own sizes. */
  const [typed, setTyped] = useState<Boxes>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const boxes = { ...boxesOf(options), ...typed };
  const changed = options.filter(({ key, sizes }) => boxes[key]!.min !== String(sizes.min) || boxes[key]!.max !== String(sizes.max));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaid(null);
    const checked = changed.map(({ key }) => ({ key, parsed: sizesSchema.safeParse({ min: Number(boxes[key]!.min || NaN), max: Number(boxes[key]!.max || NaN) }) }));
    const wrong = Object.fromEntries(checked.flatMap(({ key, parsed }) => (parsed.success ? [] : [[key, parsed.error.issues[0]!.message]])));
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) return;
    setBusy(true);
    const { wrong: answer, newer } = await post("/api/admin/teams/sizes", { sectionId, sizes: checked.map(({ key, parsed }) => ({ key, sizes: parsed.data! })) });
    setBusy(false);
    setSaid({ ok: !answer, text: answer ?? "The sizes are saved. The next draft goes by them." });
    if (newer) router.refresh();
  }
  return (
    <details className="rounded-lg border border-border bg-card px-4 py-3">
      <summary className="w-fit cursor-pointer font-medium">How many people each choice takes</summary>
      <form noValidate onSubmit={submit} aria-label="Team sizes" className="mt-3 grid gap-4">
        <ul className="divide-y divide-border">
          {options.map(({ key, title, by, usual }) => (
            <li key={key} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <p className="wrap-anywhere">{title}</p>
                {by && <p className="text-sm text-muted-foreground">Pitched by {by}</p>}
              </div>
              <div className="flex gap-3">
                {(["min", "max"] as const).map((which) => (
                  <div key={which} className="grid gap-1">
                    <Label htmlFor={`${id}-${key}-${which}`} className="text-sm">
                      {which === "min" ? "Smallest" : "Largest"}
                      <span className="sr-only"> team for {title}</span>
                    </Label>
                    <Input id={`${id}-${key}-${which}`} type="number" inputMode="numeric" min={1} max={MOST_PEOPLE} className="w-20" readOnly={busy} placeholder={String(usual[which])} value={boxes[key]![which]} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `${id}-${key}-error` : undefined} onChange={({ target }) => setTyped({ ...typed, [key]: { ...boxes[key]!, [which]: target.value } })} />
                  </div>
                ))}
              </div>
              {errors[key] && (
                <p id={`${id}-${key}-error`} role="alert" className="text-sm text-destructive sm:col-span-2">
                  {errors[key]}
                </p>
              )}
            </li>
          ))}
        </ul>
        <Button type="submit" variant="outline" className="w-fit" disabled={busy || changed.length === 0}>
          {busy ? "Saving…" : "Save the sizes"}
        </Button>
        {said && (
          <p role={said.ok ? "status" : "alert"} className={said.ok ? "text-sm" : "text-sm text-destructive"}>
            {said.text}
          </p>
        )}
      </form>
    </details>
  );
}
