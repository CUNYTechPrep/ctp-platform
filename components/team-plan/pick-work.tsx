"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { AppLink } from "@/components/ctp/app-link";
import { HelpIcon } from "@/components/ctp/help-icon";
import { SizeKey } from "@/components/team-plan/burndown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/sonner";
import type { Published, PublishList, Row } from "@/lib/brainstorm/outgoing";
import { firstWeek, type PickCard, type PickPage, type PickStep } from "@/lib/brainstorm/pick";
import { pointsOf, SIZES, type Size } from "@/lib/team-plan/sizes";
import { calledOf } from "@/lib/team-plan/ready";
import { cn } from "@/lib/utils";

import { changes, Publish } from "./publish";
import { PlanStep, useUnsavedPlan } from "./sprint-writer";
import { canRefresh, talk } from "./talk";

const PATH = "/api/me/team-work";
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const some = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
/** Check, issue, who, size and due, in a row where there's room. */
const COLUMNS = "md:grid-cols-[1.5rem_minmax(0,1fr)_12.5rem_8rem_11rem]";
const SELECT = "h-9 w-full rounded-md border border-input bg-background px-2 text-base disabled:opacity-50 sm:text-sm";
/** How much of a long Backlog is open. */
const FIRST = 12;

const sendStep = ({ teamId, sprint }: PickPage, step: PickStep["step"], heard: (status: number) => void) => talk<{ is: "pick"; page: PickPage }>(PATH, { method: "PUT", body: JSON.stringify({ teamId, sprint, step }) }, undefined, heard);
const askForList = ({ teamId, sprint }: PickPage) => talk<PublishList>(`${PATH}/publish`, { method: "POST", body: JSON.stringify({ teamId, sprint }) });
/** Can take half a minute, because it's one change a second. */
const send = (list: string, heard: (status: number) => void) => talk<Published>(`${PATH}/publish`, { method: "PUT", body: JSON.stringify({ list }) }, "We lost the connection, so we can't say what's on GitHub by now. Look there before you try again.", heard);

const WORDS = { label: "What goes to GitHub", nothing: "There's nothing to change on GitHub.", stays: "This doesn't go to GitHub", sending: "Putting it on GitHub…" };

/** The first page of a plan, where the team can pick its work: the goal, and which issues are in the sprint. What's picked goes to GitHub with one press, after a look at the list. */
export function GoalAndWork({ written, above, pick, next }: { written: Parameters<typeof PlanStep>[0]["written"]; above?: ReactNode; pick: PickPage; next: { href: string; text: string } }) {
  const router = useRouter();
  const [page, setPage] = useState(pick);
  const [from, setFrom] = useState(pick);
  if (from !== pick) {
    setFrom(pick);
    setPage(pick);
  }
  /** One more with each press of the button that goes on. */
  const [asked, setAsked] = useState(0);
  const [goes, setGoes] = useState(false);
  /** The list is open, and has the buttons that go on. */
  const [open, setOpen] = useState(false);
  const status = useRef(0);
  const pending = page.cards.filter(({ changed }) => changed).length;
  /** Each change is saved after the one before it, and the list is made once all of them are. */
  const saving = useRef(Promise.resolve());
  // What they typed since the plan was saved stays, so they don't go on without saving it.
  const typing = useUnsavedPlan();
  const typed = useRef(typing);
  useEffect(() => { typed.current = typing; }, [typing]);
  /** They can open another team while the last pick is saved. */
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);

  // Someone else's press takes a while, and this page has no other way to hear that it's done.
  useEffect(() => {
    if (!page.publishing) return;
    const timer = setTimeout(() => { if (navigator.onLine) router.refresh(); }, 5_000);
    return () => clearTimeout(timer);
  }, [page, router]);

  /** Once everything they picked meanwhile is saved. */
  async function goOn() {
    for (let last: Promise<void> | null = null; last !== saving.current; await last) last = saving.current;
    if (!here.current) return;
    if (typed.current) router.refresh();
    else router.push(next.href);
  }
  function done(rows: Row[] | null) {
    if (goes && rows?.every(({ result }) => result.is === "done")) {
      toast.success("The work is on GitHub", typed.current ? { description: "Save your goal, and then go on." } : undefined);
      void goOn();
    } else if (rows || canRefresh(status.current)) router.refresh();
  }
  return (
    <PlanStep
      written={written}
      box="goal"
      above={above}
      next={next}
      hold={open}
      note={pending > 0 ? "First you see what goes to GitHub: the week, the size and who does it." : undefined}
      waits={() => {
        if (pending === 0) return false;
        setGoes(true);
        setAsked((count) => count + 1);
        return true;
      }}
      after={
        <AdvancementCard id="work" title="Work" wide help={<HelpIcon about="picking work" />}>
          <PickWork page={page} onPage={setPage} saving={saving} />
          {pending > 0 && <p className="font-medium">{pending === 1 ? "1 issue has something that isn't on GitHub yet." : `${pending} issues have something that isn't on GitHub yet.`}</p>}
          <Publish
            publishing={page.publishing}
            pending={pending > 0}
            asked={asked}
            ask={() => saving.current.then(() => askForList(page))}
            send={(list) => { status.current = 0; return send(list, (now) => { status.current = now; }); }}
            onOpen={setOpen}
            quiet
            words={{ ...WORDS, send: (count) => `Put ${changes(count)} on GitHub`, later: goes && !typing ? "Go on without it" : "Not now" }}
            onDone={done}
            onLater={() => { if (goes && !typing) void goOn(); }}
          />
          {page.waits > 0 && <p className="text-sm text-muted-foreground">{page.waits === 1 ? "1 card on your board in Brainstorm has more that isn't on GitHub, and it stays there." : `${page.waits} cards on your board in Brainstorm have more that isn't on GitHub, and it stays there.`}</p>}
        </AdvancementCard>
      }
    />
  );
}

/** Which issues are in the sprint, with who, how big and by when, and the Backlog to pick from. Each change is kept right away. */
export function PickWork({ page, onPage, saving }: { page: PickPage; onPage: (page: PickPage) => void; saving: RefObject<Promise<void>> }) {
  const router = useRouter();
  const id = useId();
  const [said, setSaid] = useState("");
  /** The row that moved to the other list. Its box is another one there, and gets the keyboard back. */
  const moved = useRef<string | null>(null);
  /** The last page that the server gave, and what they changed on it that isn't saved yet. */
  const saved = useRef(page);
  const unsaved = useRef<{ key: string; next: Partial<PickCard> }[]>([]);
  const box = (key: string) => `${id}-${key}`;
  useEffect(() => {
    if (moved.current === null) return;
    document.getElementById(box(moved.current))?.focus();
    moved.current = null;
  });

  function change(card: PickCard, step: PickStep["step"], next: Partial<PickCard>, words: string) {
    if (unsaved.current.length === 0) saved.current = page;
    const edit = { key: card.key, next };
    unsaved.current = [...unsaved.current, edit];
    const show = () => onPage({ ...saved.current, cards: saved.current.cards.map((one) => unsaved.current.reduce((now, { key, next: its }) => (key === one.key ? { ...now, ...its, changed: true } : now), one)) });
    show();
    // One after the other, so the last one they picked is the last one that's saved.
    saving.current = saving.current.then(async () => {
      let status = 0;
      const answer = await sendStep(page, step, (now) => { status = now; });
      unsaved.current = unsaved.current.filter((one) => one !== edit);
      if (typeof answer === "string") {
        toast.error("Nothing was changed", { description: answer });
        if (canRefresh(status)) router.refresh();
      } else {
        saved.current = answer.page;
        setSaid(words);
      }
      show();
    });
  }
  const move = (card: PickCard, spot: PickCard["spot"], words: string) => change(card, { is: "move", card: card.key, place: spot ?? "backlog" }, { spot }, words);
  /** Who has it on GitHub already, when that's one of them. */
  const onIt = (card: PickCard) => { const its = page.members.filter(({ name }) => card.with.includes(name)); return its.length === 1 ? its[0]!.id : null; };
  const tick = (card: PickCard) => {
    moved.current = card.key;
    if (card.spot) move(card, null, `${card.title} is in the Backlog now.`);
    else move(card, { member: onIt(card), week: card.size === "large" ? page.weeks.at(-1)!.week : firstWeek(page.weeks, new Date()) }, `${card.title} is in the sprint now.`);
  };

  const inSprint = page.cards.filter(({ spot }) => spot !== null).sort((a, b) => a.spot!.week - b.spot!.week || a.number - b.number);
  const backlog = page.cards.filter(({ spot }) => spot === null);
  const called = calledOf(page.members.map(({ id: member, name }) => ({ member, name })));
  const nameOf = (member: string) => page.members.find((one) => one.id === member)?.name ?? "";
  const titleOf = (card: PickCard) => (
    <span className="grid min-w-0 gap-0.5">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 wrap-anywhere"><AppLink href={card.url} className="text-link underline underline-offset-4">{card.title}</AppLink> <span className="text-muted-foreground">#{card.number}{card.kind && `, ${card.kind}`}</span></span>
        {card.left !== null && <Badge variant="secondary">Left from Sprint {card.left}</Badge>}
      </span>
      {(card.changed || card.noAccount || card.with.length > 0) && <span className="text-sm text-muted-foreground">{[card.with.length > 0 && `With ${new Intl.ListFormat("en").format(card.with)}`, card.changed && "Not on GitHub yet", card.noAccount && `${nameOf(card.spot?.member ?? "")} has no GitHub account here, so GitHub shows nobody`].filter(Boolean).join(". ")}</span>}
    </span>
  );
  const tickOf = (card: PickCard) => <Checkbox id={box(card.key)} className="relative mt-1 after:absolute after:-inset-2.5" checked={card.spot !== null} aria-label={`${card.title}, in this sprint`} onCheckedChange={() => tick(card)} />;
  const rows = (cards: readonly PickCard[], label: string) => (
    <ul aria-label={label} className="grid divide-y divide-border border-t border-border">
      {cards.map((card) => (
        <li key={card.key} className={cn("grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-1 py-2.5", COLUMNS)}>
          {tickOf(card)}
          {titleOf(card)}
          <span className="col-start-2 text-sm md:col-start-4 md:text-base">{card.size ? SIZES[card.size].name : "No size"}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="grid gap-4">
      <p>Tick an issue in the Backlog to bring it in. Then say who does it, how big it is, and which class it&apos;s due by.</p>
      <p role="status" className="sr-only">{said}</p>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="font-heading text-lg font-semibold">In this sprint</h3>
        <p className="text-sm text-muted-foreground">{some(inSprint.length, "issue")}, {some(inSprint.reduce((sum, { size }) => sum + pointsOf(size), 0), "point")}{page.done > 0 && `. ${page.done === 1 ? "1 more is" : `${page.done} more are`} done already`}</p>
      </div>
      {inSprint.length === 0 ? <p className="text-muted-foreground">Nothing yet. Tick something in the Backlog.</p> : (
        <div>
          <div aria-hidden="true" className={cn("hidden gap-x-4 pb-2 text-sm font-medium text-muted-foreground md:grid", COLUMNS)}><span /><span>Issue</span><span>Who</span><span>Size</span><span>Due</span></div>
          <ul aria-label="In this sprint" className="grid divide-y divide-border border-t border-border">
            {inSprint.map((card) => {
              const spot = card.spot!;
              const field = (name: string) => `${box(card.key)}-${name}`;
              const labelOf = (name: string, words: string) => <label htmlFor={field(name)} className="text-sm text-muted-foreground md:sr-only">{words}<span className="sr-only">: {card.title}</span></label>;
              return (
                <li key={card.key} className={cn("grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-2 py-2.5 md:items-center", COLUMNS)}>
                  {tickOf(card)}
                  {titleOf(card)}
                  {/* On a phone they're under the title, and in a wide row each has its own column. */}
                  <div className="col-start-2 grid gap-2 min-[440px]:grid-cols-2 md:contents">
                    <div className="grid min-w-0 gap-1 min-[440px]:col-span-2 md:col-span-1">
                      {labelOf("who", "Who")}
                      <select id={field("who")} className={SELECT} value={spot.member ?? ""} onChange={({ target }) => { const member = target.value || null; move(card, { ...spot, member }, `${member ? nameOf(member) : "Nobody"} has ${card.title} now.`); }}>
                        <option value="">Nobody yet</option>
                        {page.members.map(({ id: member, name, you }) => <option key={member} value={member}>{name}{you && " (you)"}</option>)}
                      </select>
                    </div>
                    <div className="grid min-w-0 gap-1">
                      {labelOf("size", "Size")}
                      <select id={field("size")} className={SELECT} value={card.size ?? ""} onChange={({ target }) => { const size = (target.value || null) as Size | null; change(card, { is: "size", card: card.key, size }, { size, ...(size === "large" && { spot: { ...spot, week: page.weeks.at(-1)!.week } }) }, `${card.title}: ${size ? SIZES[size].name : "no size"}.`); }}>
                        <option value="">No size yet</option>
                        {(Object.keys(SIZES) as Size[]).map((size) => <option key={size} value={size}>{SIZES[size].name}</option>)}
                      </select>
                    </div>
                    <div className="grid min-w-0 gap-1">
                      {labelOf("due", "Due")}
                      <select id={field("due")} className={SELECT} value={spot.week} onChange={({ target }) => { const week = Number(target.value); move(card, { ...spot, week }, `${card.title} is due in Week ${week} now.`); }}>
                        {/* A large one takes the whole sprint. */}
                        {page.weeks.map(({ week, due }, at) => <option key={week} value={week} disabled={card.size === "large" && at < page.weeks.length - 1}>Week {week}, {DAY.format(new Date(due))}</option>)}
                      </select>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="grid gap-1">
        {page.members.length > 0 && <p className="text-sm text-muted-foreground">Points each: {page.members.map(({ id: member, name }) => `${called(member, name)} ${page.points[member] ?? 0}`).join(", ")}.</p>}
        <SizeKey />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="font-heading text-lg font-semibold">Backlog</h3>
          <p className="text-sm text-muted-foreground">{some(backlog.length, "issue")}</p>
        </div>
        <Button asChild size="sm" variant="outline"><Link href={`/me/team/backlog/new?${new URLSearchParams({ from: "plan", sprint: String(page.sprint), team: page.teamId })}`}>New issue</Link></Button>
      </div>
      {backlog.length === 0 ? <p className="text-muted-foreground">It&apos;s empty. Press New issue to add the first one. A feature, bug, chore or docs from GitHub without a week&apos;s milestone shows up here too.</p> : (
        <div className="grid gap-4">
          <div>
            <div aria-hidden="true" className={cn("hidden gap-x-4 pb-2 text-sm font-medium text-muted-foreground md:grid", COLUMNS)}><span /><span>Issue</span><span /><span>Size</span></div>
            {rows(backlog.slice(0, FIRST), "Backlog")}
          </div>
          {backlog.length > FIRST && <More text={`Show the ${backlog.length - FIRST} others`}>{rows(backlog.slice(FIRST), "The rest of the Backlog")}</More>}
        </div>
      )}
    </div>
  );
}
