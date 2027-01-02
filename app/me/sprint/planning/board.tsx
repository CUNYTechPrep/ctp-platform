"use client";

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { AdvancementCard, More } from "@/components/advancement/card";
import { useAskBeforeLeaving } from "@/components/ctp/use-ask-before-leaving";
import { Lines, Outside } from "@/components/team-plan/lines";
import { WaitsForPublish } from "@/components/team-plan/publish";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/sonner";
import { Textarea } from "@/components/ui/textarea";
import { MAX_IDEA, MAX_TITLE, samePlace, spotOf, writtenIn, type Card, type Place, type Step, type SuggestionView } from "@/lib/brainstorm/board";
import { adviceOn, formUrl } from "@/lib/brainstorm/draft";
import { PAUSE, type BoardAnswer, type BoardPage } from "@/lib/brainstorm/shapes";
import { INSTRUCTOR, LIVE_NAME } from "@/lib/team-plan/live";
import { cn } from "@/lib/utils";

import { CardForm } from "./card-form";
import { CardOnBoard } from "./card-on-board";
import { askAi, checkWords, look, sendStep } from "./send";
import { Publish } from "./publish";
import { Suggestions } from "./suggestions";

const DAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const EVERY = 4_000;
const NO_ANSWER = {
  "no answer": "The AI didn't answer. Your idea is still in the box, so try again in a moment, or add it as a card.",
  out: "There are no answers left today for you or your team. They're back at midnight, New York time. The board works without the AI.",
  off: "The AI isn't there on this site. The board works without it.",
  same: "",
} as const;
/** `shares`: the cards in someone else's lane that GitHub has them on too, so they aren't free. */
const points = (count: number, shares: number) => {
  const with_ = shares > 0 ? `on ${shares === 1 ? "1 card" : `${shares} cards`} with someone` : "";
  return count === 0 ? (with_ ? `O${with_.slice(1)}` : "Free") : `${count === 1 ? "1 point" : `${count} points`}${with_ && `, and ${with_}`}`;
};

/** The board. Everyone's page asks now and then whether something changed, and what someone is typing never does. */
export function Board({ first, canPublish, newIssue, onward }: { first: BoardPage; /** This site can put the whole board on GitHub. */ canPublish: boolean; /** The way to add one issue with everything in it. */ newIssue?: ReactNode; /** The button to the next step. */ onward?: ReactNode }) {
  const router = useRouter();
  const id = useId();
  const [page, setPage] = useState(first);
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [says, setSays] = useState("");
  const [trouble, setTrouble] = useState("");
  /** Where to get help, for the person on this page. It stays until they close it or ask something. */
  const [help, setHelp] = useState<{ words: string } | null>(null);
  const note = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (help) note.current?.scrollIntoView({ block: "center" });
  }, [help]);
  const [moving, setMoving] = useState<string | null>(null);
  /** The card under the mouse. The page stays as it is meanwhile, because the browser gives up when things move. */
  const [dragged, setDragged] = useState<string | null>(null);
  const dragging = useRef(false);
  const drag = (card: string | null) => {
    dragging.current = card !== null;
    setDragged(card);
  };
  const [open, setOpen] = useState<string | null>(null);
  /** How often this page changed the board itself. A look that began before that brings an older board. */
  const round = useRef(0);
  const [mine, setMine] = useState(false);
  /** How many steps this person took. */
  const steps = useRef(0);
  const { cards, suggestions, weeks, members, left } = page;
  useAskBeforeLeaving(() => idea.trim() !== "", "Your idea isn't on the board yet. Leave anyway?");

  /** Where the keyboard goes once the page shows what just changed. What had it is gone or somewhere else by then. */
  const next = useRef<string | null>(null);
  useEffect(() => {
    // A card's form keeps the keyboard for as long as it's open.
    const to = next.current !== null && !busy && open === null ? document.getElementById(next.current) : null;
    if (!to) return;
    next.current = null;
    to.focus();
  });
  /** What they did last brought the help note, so no line says that it worked, and the keyboard goes to the note. */
  const helped = useRef(false);
  function showHelp(words: string) {
    helped.current = true;
    next.current = `${id}-help`;
    setHelp({ words });
    setSays("");
  }

  /** They can go on to the next step while something is still being saved. */
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const { teamId, sprint, stamp } = page;
  useEffect(() => {
    let stopped = false;
    let waiting = false;
    const check = async () => {
      if (waiting || dragging.current || document.visibilityState !== "visible") return;
      waiting = true;
      const began = round.current;
      const answer = await look({ teamId, sprint, stamp });
      waiting = false;
      if (stopped || dragging.current || began !== round.current) return;
      if (typeof answer === "string") return setTrouble(answer);
      setTrouble("");
      if (answer.is !== "board") return;
      // Someone else did this, so their page asks the AI.
      setMine(false);
      setPage(answer.page);
    };
    const every = setInterval(() => void check(), EVERY);
    const back = () => void check();
    document.addEventListener("visibilitychange", back);
    return () => {
      stopped = true;
      clearInterval(every);
      document.removeEventListener("visibilitychange", back);
    };
  }, [teamId, sprint, stamp]);

  /** Shows what came back. A string says why it didn't work. */
  function take(answer: BoardAnswer | string): string | null {
    round.current += 1;
    if (typeof answer === "string") return answer;
    if (answer.is === "help") {
      showHelp(answer.help);
      return null;
    }
    if (answer.is !== "board") return NO_ANSWER[answer.is];
    setPage(answer.page);
    setTrouble("");
    return null;
  }
  /** After someone published, so the board shows what GitHub has now. */
  async function again() {
    const began = round.current;
    const answer = await look({ teamId, sprint, stamp: "" });
    if (began === round.current && typeof answer !== "string" && answer.is === "board") take(answer);
  }
  async function step(what: Step): Promise<string | null> {
    setBusy(true);
    steps.current += 1;
    helped.current = false;
    const wrote = writtenIn(what, "card" in what ? (cards.find(({ key }) => key === what.card) ?? null) : null).trim();
    const answer = await sendStep(page, what);
    const why = take(answer);
    if (!here.current) {
      // The page they're on now was made without this, and has no other place to say that it didn't work.
      if (why === null) router.refresh();
      else toast.error("Your last change on the board wasn't saved", { description: why });
    }
    setBusy(false);
    if (why === null) setMine(true);
    // Only this page gets the answer, and nobody waits for it.
    if (wrote && left !== null && typeof answer !== "string" && answer.is === "board") void checkWords(page, wrote).then((said) => { if (typeof said !== "string" && said.is === "help") showHelp(said.help); });
    return why;
  }
  const say = async (what: Step, done = "") => {
    const why = await step(what);
    setSays(why ?? (helped.current ? "" : done));
    return why === null;
  };
  async function ask(text: string, answers?: number): Promise<boolean> {
    if (asking) return false;
    setAsking(true);
    const began = steps.current;
    // When it looks by itself, a note about where to get help stays.
    if (text) {
      setHelp(null);
      helped.current = false;
    }
    if (text) setSays("The AI is reading it. That can take half a minute.");
    const answer = await askAi({ teamId, sprint, idea: text, ...(answers !== undefined && { answers }) });
    const why = take(answer);
    setAsking(false);
    // What they changed while it was reading is still new to it.
    if (steps.current === began) setMine(false);
    // A check of a card can bring the help note meanwhile, and no line says that something worked next to it.
    if (text) setSays(why ?? (helped.current ? "" : typeof answer !== "string" && answer.is === "board" ? (answer.added ? `${answer.added === 1 ? "There's 1 new suggestion" : `There are ${answer.added} new suggestions`} below.` : answers !== undefined ? "The AI has nothing to add." : "The AI has nothing to add. You can still add it as a card.") : ""));
    return typeof answer !== "string" && (answer.is === "board" || answer.is === "help");
  }
  // After a pause, the AI looks at what this person changed.
  const looks = useRef(ask);
  useEffect(() => {
    looks.current = ask;
  });
  const idle = mine && page.unread && !asking && open === null;
  useEffect(() => {
    if (!idle) return;
    const timer = setTimeout(() => void looks.current(""), PAUSE);
    return () => clearTimeout(timer);
  }, [idle, stamp]);

  async function addCard() {
    const [title, ...rest] = idea.trim().split("\n");
    if (!title || busy) return;
    if (title.length > MAX_TITLE) return setSays(`The first line is the card's title, and that can have up to ${MAX_TITLE} characters.`);
    if (await say({ is: "add", title: title.trim(), done: rest.join("\n").trim() })) setIdea((now) => (now === idea ? "" : now));
  }
  const canAsk = left !== null && left > 0;
  /** To the list of what's left, or to the board after the last one. */
  const answered = async (worked: Promise<boolean>) => {
    if (!(await worked)) return false;
    if (!helped.current) next.current = `${id}-${suggestions.length > 1 ? "suggests" : "board"}`;
    return true;
  };
  const accept = (one: SuggestionView, answer: string) => (one.kind === "question" && one.card === null ? ask(answer, one.id) : answered(say({ is: "accept", suggestion: one.id, ...(answer && { answer }) }, "It's on the board.")));

  const put = async (place: Place, name: string) => {
    const card = dragged ?? moving;
    setMoving(null);
    drag(null);
    if (!card) return;
    if (dragged === null) next.current = `${id}-move-${card}`;
    await say({ is: "move", card, place }, `“${cards.find(({ key }) => key === card)?.title}” is now under ${name}.`);
  };
  const picked = cards.find(({ key }) => key === moving) ?? null;
  const held = cards.find(({ key }) => key === dragged) ?? picked;
  const draw = (some: Card[], label: string, className?: string) =>
    some.length > 0 && (
      <ul aria-label={label} className={cn("grid min-w-0 gap-2", className)}>
        {some.map((card) => <CardOnBoard key={card.key} id={`${id}-move-${card.key}`} card={card} moving={moving === card.key} busy={busy} onMove={() => { next.current = moving === card.key ? `${id}-move-${card.key}` : `${id}-asks`; setMoving(moving === card.key ? null : card.key); }} onOpen={() => { setMoving(null); setOpen(card.key); }} onDrag={(on) => { setMoving(null); drag(on ? card.key : null); }} />)}
      </ul>
    );
  const spot = (place: Place, name: string, children: ReactNode, className?: string) => (
    <Spot key={name} name={name} takes={held !== null && (!samePlace(held.place, place) || (place === "backlog" && held.live)) && (place !== null || held.unsorted)} asks={dragged === null} onPut={() => void put(place, name)} className={className}>{children}</Spot>
  );
  const lanes = [...members.map(({ id: member, name, you }) => ({ member: member as string | null, name: you ? `${name} (you)` : name, load: points(page.points[member] ?? 0, cards.filter((card) => card.with.includes(name)).length) })), { member: null, name: "Nobody yet", load: "" }, ...(page.canLive ? [{ member: INSTRUCTOR, name: LIVE_NAME, load: "Your instructor codes it in class. It counts for no points." }] : [])];
  const tray = cards.filter(({ place }) => place === null);
  const backlog = cards.filter(({ place }) => place === "backlog");
  const waiting = cards.filter(({ url, changes }) => url === null || changes.length > 0);
  const last = weeks.at(-1)!;
  const publishes = canPublish && page.hasIssues;
  const adviceFor = (card: Card) => (card.url === null ? adviceOn(card, [...page.others, ...cards.map(({ key, title, url }) => ({ key, title, url, team: null, here: false }))]) : []);
  const toCheck = waiting.map((card) => ({ card, advice: adviceFor(card) })).filter(({ advice }) => advice.length > 0);
  /** Each card that isn't there yet, with the way to GitHub's own page. */
  const oneByOne = (
    <div className="grid min-w-0 gap-4">
      <ul aria-label="Cards that aren't on GitHub yet" className="grid min-w-0 gap-4">
        {waiting.map((card) => (
          <li key={card.key} className="grid min-w-0 gap-2 border-t border-border pt-4 first:border-t-0 first:pt-0">
            <p className="font-medium wrap-anywhere">{card.title}</p>
            {card.changes.length > 0 && <ul aria-label={`Changes to ${card.title}`} className="list-disc pl-5 text-sm">{card.changes.map((one) => <li key={one} className="wrap-anywhere">{one}{one === "Add words at the end" && <span className="block whitespace-pre-wrap">{card.text}</span>}</li>)}</ul>}
            {!publishes && <Advice of={adviceFor(card)} about={card.title} />}
            {card.url !== null ? <a href={card.url} target="_blank" rel="noreferrer" className="w-fit text-link underline underline-offset-4">Change it on GitHub<span className="sr-only"> {card.title}, in a new tab</span></a>
              : page.repoUrl ? <Button asChild size="sm" variant="outline" className="w-fit"><a href={formUrl(page.repoUrl, card, page.labels)} target="_blank" rel="noreferrer">Open on GitHub<span className="sr-only"> {card.title}, in a new tab</span></a></Button>
              : <p className="text-sm text-muted-foreground">Your team has no repo on the platform yet.</p>}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">GitHub&apos;s form opens filled in, and nothing is sent until you press the button there. Assign it there too, and pick the milestone if it&apos;s empty. One for the Backlog gets neither. The last class of this sprint is {DAY.format(new Date(last.due))}.</p>
    </div>
  );

  return (
    <div className="grid min-w-0 gap-8">
      <WaitsForPublish count={waiting.length} what="card" />
      <form className="grid max-w-3xl gap-2" onSubmit={(event) => { event.preventDefault(); if (idea.trim()) void (canAsk ? ask(idea.trim()).then((worked) => { if (worked) setIdea(""); }) : addCard()); }}>
        <Label htmlFor={`${id}-idea`} className="text-base">Your next idea</Label>
        <Textarea id={`${id}-idea`} rows={3} value={idea} maxLength={MAX_IDEA} readOnly={asking && idea !== ""} aria-describedby={`${id}-note`} onChange={(event) => setIdea(event.target.value)} />
        <p id={`${id}-note`} className="text-sm text-muted-foreground">Write about the project and not about people. As a card, the first line is its title.</p>
        <div className="flex flex-wrap items-center gap-3">
          {canAsk && <Button type="submit" aria-disabled={asking || !idea.trim() || undefined} className="aria-disabled:opacity-50">{asking ? "The AI is reading…" : "Ask the AI"}</Button>}
          <Button type={canAsk ? "button" : "submit"} variant={canAsk ? "outline" : "default"} aria-disabled={busy || asking || !idea.trim() || undefined} className="aria-disabled:opacity-50" onClick={canAsk ? () => { if (!asking) void addCard(); } : undefined}>Add as a card</Button>
          <p className="text-sm text-muted-foreground">{left === null ? "The AI isn't there on this site." : left === 0 ? "No answers left today." : `${left} ${left === 1 ? "answer" : "answers"} left today, for the whole team`}</p>
        </div>
        <p role="status" className="text-sm empty:sr-only">{says}</p>
        {help && (
          <div ref={note} id={`${id}-help`} role="group" aria-label="Where to get help" tabIndex={-1} className="grid gap-3 rounded-lg border-2 border-primary p-4">
            <p role="alert">{help.words}</p>
            <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => { next.current = `${id}-idea`; setHelp(null); }}>Close this note</Button>
          </div>
        )}
        {trouble && <p role="alert" className="text-sm font-medium">This page isn&apos;t up to date. {trouble}</p>}
      </form>

      <Suggestions id={`${id}-suggests`} of={suggestions} titleOf={(key) => cards.find((card) => card.key === key)?.title ?? null} busy={busy || asking} onAccept={accept} onSkip={(one) => void answered(say({ is: "skip", suggestion: one.id }, "Skipped."))} />

      <section aria-labelledby={`${id}-board`} className="grid min-w-0 gap-4">
        <div className="grid gap-1">
          <h2 id={`${id}-board`} tabIndex={-1} className="scroll-mt-20 font-heading text-xl font-semibold">The board</h2>
          <p className="text-sm text-muted-foreground">Drag a card, or press Move and then the place. A large one takes the whole sprint.{page.done > 0 && ` ${page.done === 1 ? "1 feature of this sprint is" : `${page.done} features of this sprint are`} done already.`}</p>
          {!page.hasIssues && <p className="text-sm text-muted-foreground">Your repo doesn&apos;t have CTP&apos;s GitHub app, so your issues aren&apos;t here.</p>}
        </div>
        {page.warnings.length > 0 && (
          <div role="group" aria-label="Cards in each other's way" className="grid gap-3 rounded-lg border-2 border-chart-2 p-4">
            <p className="flex items-start gap-2 font-medium"><AlertTriangle aria-hidden="true" className="mt-1 size-4 shrink-0 text-chart-2" />{page.warnings.length === 1 ? "One card can't be done in time like this" : `${page.warnings.length} cards can't be done in time like this`}</p>
            <Lines of={page.warnings.map((line) => ({ ...line, warn: false }))} />
            <p className="text-sm">Do the first part early, agree on how the two fit together and use sample data, or put one in the Backlog.</p>
          </div>
        )}
        {picked && (
          <div className="flex flex-wrap items-center gap-3">
            <p id={`${id}-asks`} tabIndex={-1} className="scroll-mt-20 font-medium outline-none wrap-anywhere">Where does “{picked.title}” go?</p>
            <Button type="button" size="sm" variant="ghost" onClick={() => { next.current = `${id}-move-${picked.key}`; setMoving(null); }}>Leave it where it is</Button>
          </div>
        )}
        {spot(null, "No place yet", <>
          <h3 className="font-semibold">No place yet</h3>
          {tray.length === 0 ? <p className="text-sm text-muted-foreground">Every card has a place.</p> : draw(tray, "Cards without a place", "sm:grid-cols-2 xl:grid-cols-3")}
        </>, "bg-muted/50 p-4")}
        <div className="grid min-w-0 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_18rem] xl:gap-3">
        <div className="grid min-w-0 gap-3">
          {lanes.map(({ member, name, load }) => {
            const here = cards.filter(({ place }) => spotOf(place)?.member === member);
            const whole = here.filter((card) => card.whole);
            return (
              <div key={member ?? "nobody"} role="group" aria-label={name} className="grid min-w-0 gap-3 rounded-xl border border-border p-3 md:grid-cols-[9rem_1fr]">
                <div><h3 className="font-semibold wrap-anywhere">{name}</h3>{load && <p className="text-sm text-muted-foreground">{load}</p>}</div>
                <div className="grid min-w-0 gap-3">
                  {draw(whole, `${name}, the whole sprint`)}
                  <div className={cn("grid min-w-0 gap-3", weeks.length === 2 && "sm:grid-cols-2", weeks.length > 2 && "sm:grid-cols-3")}>
                    {weeks.map(({ week, due }) => spot({ member, week }, `${name}, Week ${week}`, <>
                      <p className="text-sm text-muted-foreground">Week {week}, due {DAY.format(new Date(due))}</p>
                      {draw(here.filter((card) => !card.whole && spotOf(card.place)?.week === week), `${name}, Week ${week}`)}
                    </>, "p-2"))}
                  </div>
                </div>
              </div>
            );
          })}
          {(waiting.length > 0 || publishes) && (
            <AdvancementCard id="to-github" title="Publish" wide>
              <p>{waiting.length === 0 ? "GitHub has everything on the board." : publishes ? "This is what's on the board and not on GitHub yet. Read it with your team before you publish it." : "This is what's on the board and not on GitHub yet. Everything is planned? Then put it there. A card leaves this list once GitHub has it."}</p>
              {publishes && toCheck.length > 0 && (
                <div className="grid gap-2 rounded-lg border-2 border-chart-2 p-4">
                  <p id={`${id}-first`} className="font-semibold">Look at these first</p>
                  <ul aria-labelledby={`${id}-first`} className="grid gap-3">{toCheck.map(({ card, advice }) => <li key={card.key} className="grid gap-1"><p className="font-medium wrap-anywhere">{card.title}</p><Advice of={advice} about={card.title} /></li>)}</ul>
                </div>
              )}
              {publishes && <Publish key={sprint} page={page} pending={waiting.length > 0} onDone={() => void again()} />}
              {waiting.length > 0 && (publishes ? <More text="Or put one card at a time on GitHub">{oneByOne}</More> : oneByOne)}
            </AdvancementCard>
          )}
          {onward}
        </div>
        {spot("backlog", "Backlog", <>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Backlog</h2>{newIssue}</div>
          <p className="text-sm text-muted-foreground">For later, or until something else is done. These count for no points.</p>
          {backlog.length === 0 && <p className="text-sm">Nothing here.</p>}
          {draw(backlog, "Backlog", "sm:grid-cols-2 xl:grid-cols-1")}
        </>, "bg-muted/50 p-4 xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto")}
        </div>
      </section>

      {open !== null && <CardForm key={open} card={cards.find(({ key }) => key === open) ?? null} among={[...cards.map(({ key, title, url }) => ({ key, title, url, team: null, here: true })), ...page.others]} help={help} onStep={step} onClose={() => { if (next.current !== `${id}-help`) next.current = `${id}-move-${open}`; setOpen(null); }} />}
    </div>
  );
}

/** What to look at before a card goes to GitHub. */
const Advice = ({ of, about }: { of: ReturnType<typeof adviceOn>; about: string }) =>
  of.length > 0 && <ul aria-label={`Look at this first: ${about}`} className="grid gap-1 text-sm">{of.map(({ text, like }) => <li key={text} className="flex items-start gap-2"><AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 wrap-anywhere">{text}{like && <> {like.url ? <Outside href={like.url}>{like.title}</Outside> : like.title}</>}</span></li>)}</ul>;

/** A place that a card can go. */
function Spot({ name, takes, asks, onPut, className, children }: { name: string; /** The card that's picked up isn't here yet. */ takes: boolean; /** It was picked up with its button, so there's a button for here too. */ asks: boolean; onPut: () => void; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("grid min-w-0 content-start gap-2 rounded-lg border border-dashed border-border", className, takes && over && "border-solid border-ring bg-accent")}
      onDragOver={(event) => { if (takes) { event.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); if (takes) onPut(); }}
    >
      {children}
      {takes && asks && <Button type="button" size="sm" variant="outline" className="w-fit" onClick={onPut}>Put it here<span className="sr-only"> {name}</span></Button>}
    </div>
  );
}
