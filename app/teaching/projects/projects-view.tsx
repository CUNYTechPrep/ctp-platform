"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { AskFirst } from "@/components/ctp/ask-first";
import { PageHeader } from "@/components/ctp/page-header";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { FilterLinks } from "@/components/homework/filter-links";
import { Field } from "@/components/pitches/field";
import { UNSAVED } from "@/components/pitches/pitch-form";
import { PitchList } from "@/components/pitches/pitch-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatClassTime, fromNewYorkClock } from "@/lib/homework/weeks";
import type { ListChange } from "@/lib/pitches/list-change";
import { MAX, placeInWords, PREP, type ListedPitch, type ListLine, type LineStarts, type PickedBy, type ProjectsPage } from "@/lib/pitches/rules";
import { MOST_PEOPLE, sizesSchema, usualSizes } from "@/lib/pitches/sizes";
import { repoLabelsSchema, repoUrlSchema, toRepoLabels, toRepoUrl } from "@/lib/teams/teams";

type Clocks = ProjectsPage["dates"]["clocks"];
type Named = { slug: string; name: string };
/** Sends one change. Says what's wrong, or null when it's saved. `done` goes at the top of the page, or it's null when the part of the page says it itself. */
type Send = (change: ListChange, done: string | null) => Promise<string | null>;

const LINK = "font-medium text-link underline underline-offset-4";

/** Changes wait for each other, so one that hangs can't hold up the rest. */
const WAIT_MS = 15_000;

async function post(sectionId: string, change: ListChange): Promise<{ page?: ProjectsPage; message: string | null }> {
  const response = await fetch(`/api/teaching/projects/${encodeURIComponent(sectionId)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(change), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  // The time can also run out halfway through the answer, and then it can be saved.
  const body = response && ((await response.json().catch(() => null)) as { page?: ProjectsPage; message?: string } | null);
  // Without words of ours something broke, and that can be after it was saved.
  if (!response || (!body?.page && !body?.message)) return { message: "The platform can't be reached right now, so we can't tell if that was saved. Reload the page before you go on." };
  return { page: body.page, message: response.ok ? null : (body.message ?? "That wasn't saved. Try again in a moment.") };
}

/** A section's voting list, pitches and dates. A TA reads them, and an instructor changes them. */
export function ProjectsView({ sections, first }: { sections: Named[]; first: ProjectsPage }) {
  const [page, setPage] = useState(first);
  const [said, setSaid] = useState<string | null>(null);
  /** One change after the other, so an older page never comes after a newer one. */
  const turn = useRef<Promise<unknown>>(Promise.resolve());
  const { section, mayChange, item, pitches, picksHref } = page;
  const send: Send = async (change, done) => {
    setSaid(null);
    const mine = turn.current.then(() => post(section.id, change));
    turn.current = mine;
    const answer = await mine;
    if (answer.page) setPage(answer.page);
    if (!answer.message) setSaid(done);
    return answer.message;
  };
  return (
    <div className="max-w-3xl">
      <PageHeader title="Project pitches" description={`${section.name}. What its fellows can rank, and until when.`} />
      {sections.length > 1 && (
        <div className="mb-6">
          <FilterLinks label="Section" options={sections.map(({ slug, name }) => ({ href: `/teaching/projects?section=${slug}`, text: name, current: slug === section.slug }))} />
        </div>
      )}
      <div className="grid gap-10">
        <div className="grid gap-3">
          {item ? (
            <p>
              It&apos;s for the homework{" "}
              <Link href={`/homework/week/${item.week}/${item.slug}?section=${section.slug}`} className={LINK}>
                {item.title}
              </Link>{" "}
              in week {item.week}.{!item.out && " Fellows can't see it yet."}
            </p>
          ) : (
            <p>There&apos;s no homework to pitch and rank projects yet. You can fill the list already, and set the dates once the homework is imported.</p>
          )}
          <p className="flex flex-wrap gap-x-6 gap-y-2">
            {picksHref && (
              <Link href={picksHref} className={LINK}>
                What everyone picked
              </Link>
            )}
            <Link href={`/homework/review?section=${section.slug}${item ? `&week=${item.week}` : ""}`} className={LINK}>
              Who turned in what
            </Link>
          </p>
          {!mayChange && <p className="text-sm text-muted-foreground">The instructors of your track change the list and the dates, and only they and the track&apos;s staff see the rankings.</p>}
          <p role="status" className={said ? "font-medium" : "sr-only"}>
            {said}
          </p>
        </div>
        {item && <DatesPart dates={page.dates} mayChange={mayChange} send={send} />}
        <ListPart page={page} send={send} />
        <section aria-labelledby="pitches" className="grid gap-4">
          <h2 id="pitches" className="font-heading text-xl font-semibold">
            Pitches
          </h2>
          <p>They&apos;re on the list by themselves, and everyone in the section can rank them.{mayChange && " You can take one off the list."}{picksHref && " Whoever pitched for class credit gets their own project, and doesn't rank anything. The section doesn't see that."}</p>
          {pitches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nobody pitched yet.</p>
          ) : (
            <>
              <h3 className="sr-only">Everyone&apos;s pitches</h3>
              <PitchList pitches={pitches} below={(pitch) => <PitchRow pitch={pitch} mayChange={mayChange} votesOpen={page.dates.open.votes} send={send} />} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}

const Wrong = ({ children }: { children: string | null }) =>
  children && (
    <p role="alert" className="text-sm text-destructive">
      {children}
    </p>
  );

function DatesPart({ dates, mayChange, send }: { dates: ProjectsPage["dates"]; mayChange: boolean; send: Send }) {
  const id = useId();
  /** What's in the boxes, and the dates it started from. Null while it isn't open. Other changes to the page leave it alone. */
  const [draft, setDraft] = useState<{ clocks: Clocks; from: Clocks } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useAskBeforeLeaving(() => draft !== null && JSON.stringify(draft.clocks) !== JSON.stringify(draft.from), UNSAVED);
  const type = (some: Partial<Clocks>) => setDraft((before) => before && { ...before, clocks: { ...before.clocks, ...some } });
  const inWords = (name: "pitches" | "votes") => `${dates.open[name] ? "close" : "closed"} ${dates[name] ? formatClassTime(new Date(dates[name])) : "when the next class starts, which has no date yet"}`;
  /** A new date that's over already. Only the votes' date says who's late, because the homework is due then. */
  const NAMES = { pitches: "pitches", votes: "rankings" };
  const isOver = (name: "pitches" | "votes") => {
    const at = !draft || draft.clocks[name] === dates.clocks[name] ? null : fromNewYorkClock(draft.clocks[name]);
    return at !== null && at <= new Date();
  };
  const closes = (name: "pitches" | "votes") => (dates.open[name] ? `${NAMES[name]} close as soon as you save` : `${NAMES[name]} stay closed`);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const { clocks } = draft;
    if (!clocks.pitches || !clocks.votes) return setProblem("Pick a day and a time for both.");
    setBusy(true);
    const wrong = await send({ do: "dates", ...clocks }, "The dates are saved.");
    setBusy(false);
    setProblem(wrong);
    if (!wrong) setDraft(null);
  }
  return (
    <section aria-labelledby="dates" className="grid gap-4">
      <h2 id="dates" className="font-heading text-xl font-semibold">
        Dates
      </h2>
      <ul className="grid list-disc gap-1 pl-5">
        <li>Pitches {inWords("pitches")}.</li>
        <li>
          Rankings {inWords("votes")}. The homework {dates.open.votes ? "is" : "was"} due then.
        </li>
      </ul>
      {!dates.set && <p className="text-sm text-muted-foreground">{mayChange ? "You haven't set these yet" : "Nobody set these yet"}, so both are when the next class starts.</p>}
      {mayChange && !draft && (
        <Button variant="outline" className="w-fit" onClick={() => setDraft({ clocks: dates.clocks, from: dates.clocks })}>
          Change the dates
        </Button>
      )}
      {draft && (
        <form noValidate onSubmit={submit} aria-label="The dates" className="grid gap-4 rounded-lg border border-border bg-card p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id={`${id}-pitches`} label="Pitches close" required>
              {(wiring) => <Input {...wiring} type="datetime-local" value={draft.clocks.pitches} disabled={busy} onChange={({ target }) => type({ pitches: target.value })} />}
            </Field>
            <Field id={`${id}-votes`} label="Rankings close" required>
              {(wiring) => <Input {...wiring} type="datetime-local" value={draft.clocks.votes} disabled={busy} onChange={({ target }) => type({ votes: target.value })} />}
            </Field>
          </div>
          <p className="text-sm text-muted-foreground">In New York time. After these, nobody can pitch or rank anymore. A later date opens it again.</p>
          <div role="status" className="grid gap-2 text-sm font-medium empty:sr-only">
            {isOver("pitches") && <p>That&apos;s in the past, so {closes("pitches")}. The pitches that are in stay on the list.</p>}
            {isOver("votes") && <p>That&apos;s in the past, so {closes("votes")}. Whoever turned it in after that time shows as late.</p>}
          </div>
          <Wrong>{problem}</Wrong>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save the dates"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setProblem(null);
                setDraft(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function ListPart({ page: { lines, prep, mayChange, copyFrom, section, dates, partners = [] }, send }: { page: ProjectsPage; send: Send }) {
  const [adding, setAdding] = useState(false);
  /** The choice they moved last. Only that one says where it is now. */
  const [moved, setMoved] = useState<string | null>(null);
  const [notCopied, setNotCopied] = useState<string | null>(null);
  return (
    <section aria-labelledby="list" className="grid gap-4">
      <h2 id="list" className="font-heading text-xl font-semibold">
        Voting list
      </h2>
      <p>{mayChange ? "Everything fellows can rank besides their pitches. Only this section has this list." : "What fellows can rank besides the pitches."}</p>
      {lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{mayChange ? "You haven't added anything yet." : "Nothing is added yet."}</p>
      ) : (
        <ol className="divide-y divide-border rounded-lg border border-border bg-card">
          {lines.map((line, index) => (
            <LineRow key={line.id} line={line} place={index + 1} count={lines.length} moved={moved === line.id} onMoved={(yes) => setMoved(yes ? line.id : null)} mayChange={mayChange} votesOpen={dates.open.votes} partners={partners} send={send} />
          ))}
        </ol>
      )}
      <PrepRow prep={prep} mayChange={mayChange} send={send} />
      {mayChange && copyFrom.length > 0 && (
        <div className="grid gap-2">
          <h3 className="font-medium">Start with another section&apos;s list</h3>
          <div className="flex flex-wrap gap-2">
            {copyFrom.map(({ id, name, count }) => (
              <AskFirst
                key={id}
                name={name}
                title={`Copy the list of ${name}?`}
                body={<p>{count === 1 ? "Its one choice is" : `Its ${count} choices are`} added to {section.name}. The two lists are separate after that.</p>}
                doIt="Copy it"
                doing="Copying…"
                keep="Not now"
                quiet
                trigger={<Button variant="outline">Copy a list: {name}</Button>}
                onYes={async () => {
                  setNotCopied(await send({ do: "copy", from: id }, "The list is copied."));
                  return true;
                }}
              />
            ))}
          </div>
        </div>
      )}
      {/* Outside of the box above, because nothing can be left to copy by then. */}
      <Wrong>{notCopied}</Wrong>
      {mayChange &&
        (adding ? (
          <LineForm label="A new choice" save="Add to the list" title="" about="" team={{ starts: NEW_STARTS, partners }} another onCancel={() => setAdding(false)} onSave={(words) => send({ do: "add", ...words }, null)} />
        ) : (
          <Button className="w-fit" onClick={() => setAdding(true)}>
            Add a choice
          </Button>
        ))}
    </section>
  );
}

type Partners = NonNullable<ProjectsPage["partners"]>;
const NEW_STARTS: LineStarts = { sizes: usualSizes("choice:", null), repoUrl: "", repoLabels: [], partners: [] };
/** What a choice says about its team, as it's typed. */
type Typed = { min: string; max: string; partners: string[]; repoUrl: string; repoLabels: string };
const typedOf = ({ sizes, partners, repoUrl, repoLabels }: LineStarts): Typed => ({ min: String(sizes.min), max: String(sizes.max), partners, repoUrl, repoLabels: repoLabels.join(", ") });
const sameTyped = (one: Typed, other: Typed) => JSON.stringify(one) === JSON.stringify(other);
type Checked = { sizes?: LineStarts["sizes"]; partners?: string[]; repoUrl?: string; repoLabels?: string[] };

/** What to save of it, or what's wrong with each box. What nobody touched stays out, because the page with the picks can have changed a size meanwhile. */
function checkTeam(typed: Typed, before: Typed): { ok: true; team: Checked } | { ok: false; wrong: Partial<Record<"sizes" | "repoUrl" | "repoLabels", string>> } {
  const sizes = typed.min === before.min && typed.max === before.max ? null : sizesSchema.safeParse({ min: Number(typed.min || NaN), max: Number(typed.max || NaN) });
  const [repoUrl, repoLabels] = [repoUrlSchema.safeParse(toRepoUrl(typed.repoUrl)), repoLabelsSchema.safeParse(toRepoLabels(typed.repoLabels))];
  const problem = (result: { success: boolean; error?: { issues: { message: string }[] } } | null) => (result && !result.success ? result.error?.issues[0]?.message : undefined);
  if (sizes?.success === false || !repoUrl.success || !repoLabels.success) return { ok: false, wrong: { sizes: problem(sizes), repoUrl: problem(repoUrl), repoLabels: problem(repoLabels) } };
  return { ok: true, team: { ...(sizes && { sizes: sizes.data }), ...(typed.partners !== before.partners && { partners: typed.partners }), ...(typed.repoUrl !== before.repoUrl && { repoUrl: repoUrl.data }), ...(typed.repoLabels !== before.repoLabels && { repoLabels: repoLabels.data }) } };
}

function LineForm({ label, save, title, fixedTitle = false, about, team, another = false, onSave, onCancel }: { label: string; save: string; title: string; /** Only the description can change. */ fixedTitle?: boolean; about: string; /** What it says about its team. Not for interview prep, which has no project. */ team?: { starts: LineStarts; partners: Partners }; /** Stays open and empties after a save, for the next one. */ another?: boolean; onSave: (words: { title: string; about: string } & Checked) => Promise<string | null>; onCancel: () => void }) {
  const id = useId();
  const [words, setWords] = useState({ title, about });
  const [before] = useState(() => typedOf(team?.starts ?? NEW_STARTS));
  const [typed, setTyped] = useState(before);
  const more = useRef<HTMLDetailsElement>(null);
  const [wrongTeam, setWrongTeam] = useState<Partial<Record<"sizes" | "repoUrl" | "repoLabels", string>>>({});
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);
  useAskBeforeLeaving(() => words.title !== title || words.about !== about || !sameTyped(typed, before), UNSAVED);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = { title: words.title.trim(), about: words.about.trim() };
    setMissing(sent.title === "");
    const checked = team ? checkTeam(typed, before) : null;
    setWrongTeam(checked?.ok === false ? checked.wrong : {});
    if (sent.title === "") return document.getElementById(`${id}-title`)?.focus();
    if (checked?.ok === false) {
      const { sizes, repoUrl } = checked.wrong;
      // They can have closed it over what's wrong.
      if (more.current && (repoUrl || checked.wrong.repoLabels)) more.current.open = true;
      return document.getElementById(`${id}-${sizes ? "min" : repoUrl ? "repo" : "labels"}`)?.focus();
    }
    setBusy(true);
    setAdded(null);
    const wrong = await onSave({ ...sent, ...checked?.team });
    setBusy(false);
    setProblem(wrong);
    if (wrong) return;
    if (!another) return onCancel();
    setAdded(sent.title);
    setWords({ title, about });
    setTyped(before);
    document.getElementById(`${id}-title`)?.focus();
  }
  return (
    <form noValidate onSubmit={submit} aria-label={label} className="grid w-full gap-4 rounded-lg border border-border bg-card p-4">
      {!fixedTitle && (
        <Field id={`${id}-title`} label="Title" required error={missing ? "Give it a title." : undefined}>
          {(wiring) => <Input {...wiring} autoFocus maxLength={MAX.title} value={words.title} readOnly={busy} onChange={({ target }) => setWords({ ...words, title: target.value })} />}
        </Field>
      )}
      <Field id={`${id}-about`} label="Short description (optional)">
        {(wiring) => <Textarea {...wiring} autoFocus={fixedTitle} rows={2} maxLength={MAX.about} value={words.about} readOnly={busy} onChange={({ target }) => setWords({ ...words, about: target.value })} />}
      </Field>
      {team && (
        <>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">How many people its team takes</legend>
            <div className="flex gap-3">
              {(["min", "max"] as const).map((which) => (
                <div key={which} className="grid gap-1">
                  <Label htmlFor={`${id}-${which}`}>{which === "min" ? "Smallest" : "Largest"}</Label>
                  <Input id={`${id}-${which}`} type="number" inputMode="numeric" min={1} max={MOST_PEOPLE} className="w-20" value={typed[which]} readOnly={busy} aria-invalid={Boolean(wrongTeam.sizes)} aria-describedby={wrongTeam.sizes ? `${id}-sizes-error` : undefined} onChange={({ target }) => setTyped({ ...typed, [which]: target.value })} />
                </div>
              ))}
            </div>
            {wrongTeam.sizes && <p id={`${id}-sizes-error`} role="alert" className="text-sm text-destructive">{wrongTeam.sizes}</p>}
          </fieldset>
          {/* Open when there's something in it, so nothing that's set is out of sight. */}
          <details ref={more} open={before.partners.length > 0 || before.repoUrl !== "" || before.repoLabels !== "" || undefined}>
            <summary className="w-fit cursor-pointer text-sm font-medium">Its partner, repo and labels (optional)</summary>
            <div className="mt-3 grid gap-4">
              <p className="text-sm text-muted-foreground">The team&apos;s form starts with these, so nobody types them twice. Fellows don&apos;t see them here, and a partner sees nothing until you save the team with them.</p>
              <fieldset className="grid gap-2" disabled={busy}>
                <legend className="mb-2 text-sm font-medium">EPL partners</legend>
                {team.partners.length === 0 && <p className="text-sm text-muted-foreground">No EPL partner works with this cohort. Someone who manages cohorts adds them on the cohort&apos;s page.</p>}
                {team.partners.map((partner) => (
                  <div key={partner.id} className="flex items-center gap-2">
                    <Checkbox id={`${id}-${partner.id}`} checked={typed.partners.includes(partner.id)} onCheckedChange={(on) => setTyped({ ...typed, partners: on === true ? [...typed.partners, partner.id] : typed.partners.filter((one) => one !== partner.id) })} />
                    <Label htmlFor={`${id}-${partner.id}`} className="font-normal">{partner.name}</Label>
                  </div>
                ))}
                {typed.partners.length > 0 && <p className="text-sm text-muted-foreground">A new team for this one plans its sprints with the partner, and not on the platform. You can change that on the team.</p>}
              </fieldset>
              <Field id={`${id}-repo`} label="GitHub repo" error={wrongTeam.repoUrl}>
                {(wiring) => <Input {...wiring} type="url" placeholder="https://github.com/owner/name" value={typed.repoUrl} readOnly={busy} onChange={({ target }) => setTyped({ ...typed, repoUrl: target.value })} />}
              </Field>
              <Field id={`${id}-labels`} label="Labels, if teams share that repo" hint="Each team needs its own. Put a comma between two." error={wrongTeam.repoLabels}>
                {(wiring) => <Input {...wiring} placeholder="module: admin" value={typed.repoLabels} readOnly={busy} onChange={({ target }) => setTyped({ ...typed, repoLabels: target.value })} />}
              </Field>
            </div>
          </details>
        </>
      )}
      <Wrong>{problem}</Wrong>
      {another && (
        <p role="status" className={added ? "text-sm font-medium" : "sr-only"}>
          {added && `${added} is on the list. You can add another one.`}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : save}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {added && words.title === "" && words.about === "" && sameTyped(typed, before) ? "Done" : "Cancel"}
        </Button>
      </div>
    </form>
  );
}

/** "3 to 5 people. Partner: Tomas Reyes. Repo: example/map, with the label module: map." */
function startsInWords({ sizes: { min, max }, partners: linked, repoUrl, repoLabels }: LineStarts, partners: Partners): string {
  const whose = partners.filter(({ id }) => linked.includes(id)).map(({ name }) => name);
  const labels = repoLabels.length > 0 ? `${repoLabels.length === 1 ? "label" : "labels"} ${inOneLine(repoLabels)}` : "";
  return [
    min === max ? (min === 1 ? "1 person" : `${min} people`) : `${min} to ${max} people`,
    whose.length > 0 && `${whose.length === 1 ? "Partner" : "Partners"}: ${inOneLine(whose)}`,
    repoUrl ? `Repo: ${repoUrl.replace("https://github.com/", "")}${labels && `, with the ${labels}`}` : labels && `Its ${labels}`,
  ].filter(Boolean).join(". ") + ".";
}

const names = (all: PickedBy[]) => all.map(({ name, away }) => (away ? `${name} (not in this section now)` : name)).join(", ");

/** Nothing for a TA. */
function WhoPicked({ pickedBy }: { pickedBy: PickedBy[] | null }) {
  if (!pickedBy) return null;
  return (
    <div className="text-sm text-muted-foreground">
      {pickedBy.length === 0 ? (
        <p>Nobody ranked this.</p>
      ) : (
        [...new Set(pickedBy.map(({ rank }) => rank))].map((rank) => {
          const all = pickedBy.filter((one) => one.rank === rank);
          const words = placeInWords(rank);
          return <p key={rank} className="break-words">{`${words.charAt(0).toUpperCase()}${words.slice(1)} choice of ${all.length}: ${names(all)}`}</p>;
        })
      )}
    </div>
  );
}

/** Every section has this one, so only what it says can change. */
function PrepRow({ prep: { about, saved, pickedBy }, mayChange, send }: { prep: ProjectsPage["prep"]; mayChange: boolean; send: Send }) {
  /** What it said when they started to edit. A save names it, so it can't go over someone else's. */
  const [editing, setEditing] = useState<{ about: string; saved: string | null } | null>(null);
  return (
    <div className="grid min-w-0 gap-3 rounded-lg border border-border bg-card p-4">
      <div className="min-w-0">
        <p className="break-words font-medium">{PREP.title}</p>
        {!editing && <p className="whitespace-pre-line break-words text-sm">{about}</p>}
        <p className="text-sm text-muted-foreground">Every section&apos;s list has this one.</p>
      </div>
      {editing && <LineForm label={`Edit ${PREP.title}`} save="Save" title={PREP.title} fixedTitle about={editing.about} onCancel={() => setEditing(null)} onSave={(words) => send({ do: "prep", about: words.about, expected: editing.saved }, `${PREP.title} is saved.`)} />}
      <WhoPicked pickedBy={pickedBy} />
      {mayChange && !editing && (
        <Button variant="ghost" size="sm" className="-ml-3 w-fit" onClick={() => setEditing({ about, saved })}>
          Edit<span className="sr-only"> the description of {PREP.title}</span>
        </Button>
      )}
    </div>
  );
}

const inOneLine = (all: string[]) => new Intl.ListFormat("en", { type: "conjunction" }).format(all);
/** Up to four by name. The page behind the question has all of them. */
const whoRanked = (all: string[]) => (all.length > 4 ? `${all.length} fellows` : inOneLine(all));

/** Who ranked a pitch, and taking it off the list. Its writer and whoever ranked it read on their own page that it's gone. */
function PitchRow({ pitch: { id, title, by, off, credit, pickedBy, teams = [], writerOnTeam }, mayChange, votesOpen, send }: { pitch: ListedPitch; mayChange: boolean; votesOpen: boolean; send: Send }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const button = useRef<HTMLDivElement>(null);
  /** The button they pressed is another one once it's saved, so the focus goes to that. */
  const [changed, setChanged] = useState(false);
  useEffect(() => {
    if (!changed || busy) return;
    setChanged(false);
    // They can be in another box by now, when it was slow. The question before it takes the focus with it when it closes.
    const at = document.activeElement;
    if (at && at !== document.body && !button.current?.contains(at) && !at.closest('[role="dialog"]')) return;
    button.current?.querySelector("button")?.focus();
  }, [changed, busy]);
  async function change(next: boolean) {
    setBusy(true);
    const wrong = await send({ do: "pitch", id, off: next }, next ? `${title} is off the list.` : `${title} is on the list again.`);
    setBusy(false);
    setProblem(wrong);
    setChanged(!wrong);
  }
  const lose = (pickedBy ?? []).filter(({ away }) => !away).map(({ name }) => name);
  const forWhom = <span className="sr-only"> {title}</span>;
  return (
    <>
      <WhoPicked pickedBy={pickedBy} />
      {mayChange && (
        <div ref={button} className="-ml-3">
          {off ? (
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void change(false)}>
              Put it back on the list{forWhom}
            </Button>
          ) : (
            <AskFirst
              name={title}
              title={`Take ${title} off the list?`}
              body={
                <>
                  <p>
                    The section can&apos;t see it or rank it anymore. {by} keeps what they wrote, and their homework page says that an instructor took it off. You can put it back.
                  </p>
                  {teams.length > 0 && <p>{inOneLine(teams)} {teams.length === 1 ? "was" : "were"} put together for it. {teams.length === 1 ? "The team stays" : "The teams stay"} as {teams.length === 1 ? "it is" : "they are"}, but its fellows can&apos;t read the pitch on their team&apos;s page anymore.</p>}
                  {credit === "YES" && !writerOnTeam && <p>It&apos;s {by}&apos;s project for class credit, so they {votesOpen ? "have to rank their choices then" : "need another one. Rankings are closed, so put them on a team yourself"}.</p>}
                  {lose.length > 0 && <p>{whoRanked(lose)} ranked it. {votesOpen ? "Whoever isn't on a team yet reads that in their homework list, and can rank again." : "Rankings are closed, so they can't change their ranking."}</p>}
                </>
              }
              doIt="Take it off the list"
              doing="Taking it off…"
              keep="Keep it on the list"
              trigger={<Button variant="ghost" size="sm" disabled={busy}>Take it off the list{forWhom}</Button>}
              onYes={async () => {
                await change(true);
                return true;
              }}
            />
          )}
        </div>
      )}
      <Wrong>{problem}</Wrong>
    </>
  );
}

const BY = { top: "top", up: -1, down: 1 } as const;
type Move = keyof typeof BY;

function LineRow({ line, place, count, moved, onMoved, mayChange, votesOpen, partners, send }: { line: ListLine; /** From 1. */ place: number; count: number; moved: boolean; onMoved: (yes: boolean) => void; mayChange: boolean; votesOpen: boolean; partners: Partners; send: Send }) {
  /** The choice as it was when they started to edit. A save names it, so it can't go over someone else's. */
  const [editing, setEditing] = useState<Pick<ListLine, "title" | "about" | "updatedAt" | "starts"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { id, title, about, hidden, updatedAt, pickedBy, starts } = line;
  async function change(what: ListChange, done: string) {
    setBusy(true);
    setProblem(await send(what, done));
    setBusy(false);
  }
  /** Which button they moved it with. The row goes somewhere else in the list then, and the browser forgets where they were. */
  const movedBy = useRef<Move>("up");
  /** Where to go once it's saved. A button that's busy can lose the focus too. */
  const goBack = useRef<"move" | "hide" | null>(null);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const to = goBack.current;
    if (!to || busy) return;
    goBack.current = null;
    // They can be in another box by now, when it was slow.
    const at = document.activeElement;
    if (at && at !== document.body && !row.current?.contains(at)) return;
    if (to === "hide") return row.current?.querySelector<HTMLElement>("[data-hide]")?.focus();
    const button = (by: Move) => row.current?.querySelector<HTMLElement>(`[data-move="${by}"]`);
    // The first one has no Move up, and the last one no Move down.
    (button(movedBy.current) ?? button(movedBy.current === "down" ? "up" : "down"))?.focus();
  }, [busy]);
  async function move(by: Move) {
    movedBy.current = by;
    onMoved(false);
    setBusy(true);
    const wrong = await send({ do: "move", id, by: BY[by] }, null);
    setProblem(wrong);
    setBusy(false);
    if (wrong) return;
    goBack.current = "move";
    onMoved(true);
  }
  async function hide() {
    goBack.current = "hide";
    await change({ do: "hide", id, hidden: !hidden }, hidden ? `${title} is on the list again.` : `${title} is hidden.`);
  }
  /** Whoever hiding it does something to. A vote of someone who left is for this section's list, so nothing changes for them. */
  const lose = hidden ? [] : (pickedBy ?? []).filter(({ away }) => !away).map(({ name }) => name);
  const small = { variant: "ghost", size: "sm", disabled: busy } as const;
  const forWhom = <span className="sr-only"> {title}</span>;
  return (
    <li ref={row} className="grid min-w-0 gap-3 p-4">
      {editing ? (
        <LineForm label={`Edit ${title}`} save="Save" title={editing.title} about={editing.about} team={editing.starts && { starts: editing.starts, partners }} onCancel={() => setEditing(null)} onSave={(words) => send({ do: "edit", id, expected: editing.updatedAt, ...words, ...(words.sizes && editing.starts && { sizesFrom: editing.starts.sizes }) }, `${words.title} is saved.`)} />
      ) : (
        <div className="min-w-0">
          <p className="break-words font-medium">
            {title} {hidden && <Badge variant="outline">Hidden</Badge>}
          </p>
          {about && <p className="whitespace-pre-line break-words text-sm">{about}</p>}
          {starts && <p className="wrap-anywhere text-sm text-muted-foreground">{startsInWords(starts, partners)}</p>}
        </div>
      )}
      <WhoPicked pickedBy={pickedBy} />
      {mayChange && !editing && (
        <div className="-ml-3 flex flex-wrap gap-1">
          <Button {...small} onClick={() => setEditing({ title, about, updatedAt, starts })}>
            Edit{forWhom}
          </Button>
          {place > 2 && (
            <Button {...small} data-move="top" onClick={() => void move("top")}>
              Move to the top{forWhom}
            </Button>
          )}
          {place > 1 && (
            <Button {...small} data-move="up" onClick={() => void move("up")}>
              Move up{forWhom}
            </Button>
          )}
          {place < count && (
            <Button {...small} data-move="down" onClick={() => void move("down")}>
              Move down{forWhom}
            </Button>
          )}
          {lose.length > 0 ? (
            <AskFirst
              name={title}
              title={`Hide ${title}?`}
              body={
                <p>
                  {whoRanked(lose)} ranked it. {votesOpen ? "Whoever isn't on a team yet reads that in their homework list, and can rank again." : "Rankings are closed, so they can't change their ranking."}
                </p>
              }
              doIt="Hide it"
              doing="Hiding…"
              keep="Keep it on the list"
              trigger={<Button {...small}>Hide{forWhom}</Button>}
              onYes={async () => {
                await hide();
                return true;
              }}
            />
          ) : (
            <Button {...small} data-hide onClick={() => void hide()}>
              {hidden ? "Show" : "Hide"}
              {forWhom}
            </Button>
          )}
          {pickedBy?.length === 0 && (
            <AskFirst
              name={title}
              title={`Delete ${title}?`}
              body={<p>Nobody ranked it. If a team was put together for it, the team stays, but its page doesn&apos;t say anymore what it&apos;s for.</p>}
              doIt="Delete"
              doing="Deleting…"
              onYes={async () => {
                await change({ do: "remove", id }, `${title} is deleted.`);
                return true;
              }}
            />
          )}
        </div>
      )}
      {mayChange && (
        <p role="status" className={moved ? "text-sm font-medium" : "sr-only"}>
          {moved && `${title} is number ${place} of ${count} now.`}
        </p>
      )}
      <Wrong>{problem}</Wrong>
    </li>
  );
}
