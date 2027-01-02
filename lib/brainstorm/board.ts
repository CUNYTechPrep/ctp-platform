// The board of a sprint in Brainstorm (docs/brainstorm.md): new cards, and changes to issues that aren't on GitHub yet. An issue itself is never
// kept here. It's read from what GitHub says each time, and as soon as GitHub has a change, the board lets go of it. So the two can't disagree. Pure.

import { z } from "zod";

import { clashLine, inOrder, onFeature } from "../team-plan/clashes";
import { INSTRUCTOR } from "../team-plan/live";
import { pointsOf, SIZES, type Size } from "../team-plan/sizes";
import type { Line, Wait } from "../team-plan/timeline";
import { likeness } from "./alike";

export const MAX_IDEA = 2_000;
export const MAX_TITLE = 200;
export const MAX_DONE = 1_500;
export const MAX_DRAFTS = 40;
/** Suggestions that wait for an answer. The oldest go first. */
export const MAX_SUGGESTIONS = 12;
const MAX_CHANGES = 100;
const MAX_SKIPPED = 100;
const MAX_LINKS = 10;
export const TYPES = ["type: feature", "type: bug", "type: chore", "type: docs"] as const;

/** "d3" is a new card, and "123#7" an issue: GitHub's number of the repo, and its own. */
const ref = z.string().regex(/^(d\d{1,6}|[\w-]{1,60}#\d{1,9})$/);
const size = z.enum(Object.keys(SIZES) as [Size, ...Size[]]).nullable();
/** Who does it, by their place on the team or INSTRUCTOR for live coding, and the week it's due. The Backlog is for later, so it has neither. Null is a card that nobody sorted yet. */
const place = z.union([z.strictObject({ member: z.string().min(1).max(64).nullable(), week: z.number().int().min(1).max(60) }), z.literal("backlog")]).nullable();
/** Where the AI says a week, this is the Backlog. */
export const BACKLOG_WEEK = 0;
const title = z.string().trim().min(1, "Give it a title.").max(MAX_TITLE, `A title can have up to ${MAX_TITLE} characters.`);
const text = z.string().trim().max(MAX_DONE, `This can have up to ${MAX_DONE} characters.`);
const id = z.number().int().min(1);
/** What someone writes about a new issue. */
export const issueWords = { title, done: text, size, type: z.enum(TYPES) };

const draftSchema = z.object({ id, title: z.string(), done: z.string(), type: z.enum(TYPES), size, place, blockedBy: z.array(z.string()), rev: z.number() });
/** Only what's different from GitHub. `add` is what goes under the issue's own words, which the platform doesn't have. */
const changeSchema = z.object({ title: z.string().optional(), size: size.optional(), place: place.optional(), add: z.string().optional(), blockedBy: z.array(z.string()).optional(), close: z.literal(true).optional() });
const fields = z.enum(["title", "size", "week", "text", "close"]);
const suggestionSchema = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("card"), title: z.string(), done: z.string(), size, week: z.number().nullable(), blockedBy: z.array(z.string()) }),
  z.object({ id, kind: z.literal("change"), card: z.string(), field: fields, value: z.string() }),
  z.object({ id, kind: z.literal("link"), card: z.string(), by: z.string() }),
  z.object({ id, kind: z.literal("question"), card: z.string().nullable(), text: z.string() }),
]);
export const boardSchema = z.object({ next: id, drafts: z.array(draftSchema), changes: z.record(z.string(), changeSchema), suggestions: z.array(suggestionSchema), skipped: z.array(z.string()) });
export type Board = z.infer<typeof boardSchema>;
export type Draft = Board["drafts"][number];
export type Change = Board["changes"][string];
export type Place = Draft["place"];
export type Suggestion = Board["suggestions"][number];
type NoId<T> = T extends unknown ? Omit<T, "id"> : never;
export type NewSuggestion = NoId<Suggestion>;
export type ChangeField = z.infer<typeof fields>;

/** Each sprint counts its cards from another number, so a card in the Backlog can go to another sprint's board and stay the same one. */
export const emptyBoard = (sprint: number): Board => ({ ...EMPTY, next: sprint * 10_000 + 1 });
export const EMPTY: Board = { next: 1, drafts: [], changes: {}, suggestions: [], skipped: [] };
export const readBoard = (value: unknown): Board => boardSchema.safeParse(value).data ?? EMPTY;

/** A number for what something says. Something else gives another one. */
export function digest(value: unknown): number {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify(value)) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return hash;
}
/** The first part of some words, without half of an emoji at the end. The database takes no half ones. */
export const cut = (words: string, most: number): string => words.slice(0, most).replace(/[\uD800-\uDBFF]$/, "");

/** One step on the board. `rev` is another one as soon as a card's words change, here or on GitHub, so nobody writes over what someone else just wrote. */
export const stepSchema = z.discriminatedUnion("is", [
  z.strictObject({ is: z.literal("add"), title, done: text }),
  z.strictObject({ is: z.literal("edit"), card: ref, rev: z.number().int(), title, text, size, type: z.enum(TYPES).optional() }),
  z.strictObject({ is: z.literal("move"), card: ref, place }),
  z.strictObject({ is: z.literal("size"), card: ref, size }),
  z.strictObject({ is: z.literal("link"), card: ref, by: ref, on: z.boolean() }),
  z.strictObject({ is: z.literal("close"), card: ref, on: z.boolean() }),
  /** Takes a new card off the board, or lets go of the changes to an issue. */
  z.strictObject({ is: z.literal("undo"), card: ref }),
  z.strictObject({ is: z.literal("accept"), suggestion: id, answer: text.optional() }),
  z.strictObject({ is: z.literal("skip"), suggestion: id }),
]);
export type Step = z.infer<typeof stepSchema>;

/** The lines that someone wrote in a step, without what was on the card before, which can be a teammate's. */
export function writtenIn(step: Step, card: { title: string; text: string } | null): string {
  if (step.is === "add") return [step.title, step.done].filter(Boolean).join("\n");
  if (step.is === "accept") return step.answer ?? "";
  if (step.is !== "edit") return "";
  const there = new Set([card?.title, ...(card?.text ?? "").split("\n")].map((line) => line?.trim()));
  return [step.title, ...step.text.split("\n")].filter((line) => line.trim() && !there.has(line.trim())).join("\n");
}

/** An issue as GitHub says it is now. */
export type BoardIssue = {
  key: string;
  number: number;
  title: string;
  url: string;
  open: boolean;
  /** Theirs to plan: a feature in the team's own repo, with its label where teams share one. */
  own: boolean;
  team: { id: string; name: string };
  /** Only for one that isn't a feature. */
  kind?: string;
  size: Size | null;
  week: number | null;
  /** The class of its own team that it's due by. */
  due: Date | null;
  assigneeIds: string[];
  /** It has the label for live coding. */
  live?: boolean;
  blockedBy: string[];
  /** The sprint that its label "carried over: sprint 1" names. */
  carried?: number | null;
};
export type Facts = {
  team: { id: string; name: string };
  /** The sprint's weeks and their classes. */
  weeks: { week: number; due: Date }[];
  /** The sprint that a week before it was in. */
  sprintOf: (week: number) => number;
  members: { id: string; name: string; gitHubIds: string[] }[];
  issues: BoardIssue[];
  /** The team can give an issue to the instructor of its class. */
  canLive?: boolean;
  now: Date;
};

const isDraft = (key: string) => key.startsWith("d");
export const draftKey = ({ id: one }: { id: number }) => `d${one}`;
const lastWeek = ({ weeks }: Facts) => weeks.at(-1)!.week;
/** A large one takes the whole sprint, so it's due at its last class. */
const fits = (at: Place, how: Size | null, facts: Facts): Place => (at && at !== "backlog" && how === "large" ? { ...at, week: lastWeek(facts) } : at);
/** Who and when. Null in the Backlog too. */
export const spotOf = (at: Place) => (at === "backlog" ? null : at);
export const samePlace = (a: Place, b: Place) => (a === "backlog") === (b === "backlog") && spotOf(a)?.member === spotOf(b)?.member && spotOf(a)?.week === spotOf(b)?.week;
const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The people on the team that GitHub has on an issue. */
const doers = ({ assigneeIds }: BoardIssue, { members }: Facts) => members.filter(({ gitHubIds }) => gitHubIds.some((one) => assigneeIds.includes(one)));
/** Someone on the team, or its instructor. */
const canHave = (member: string | null, { members, canLive }: Facts) => members.some(({ id: one }) => one === member) || (member === INSTRUCTOR && canLive === true);
export const isWithInstructor = ({ live }: BoardIssue, { canLive }: Facts): boolean => live === true && canLive === true;
/** Where GitHub says it goes. An issue without a week is in the Backlog, and so is one with a week after this sprint, because nobody plans that yet. One left from an earlier sprint has to be sorted. */
export const placeOnGitHub = (issue: BoardIssue, facts: Facts): Place => (issue.week === null || issue.week > lastWeek(facts) ? "backlog" : facts.weeks.some(({ week }) => week === issue.week) ? { member: isWithInstructor(issue, facts) ? INSTRUCTOR : (doers(issue, facts)[0]?.id ?? null), week: issue.week! } : null);

/** An open one of theirs: in this sprint, left from an earlier one, or in the Backlog. */
const isOnBoard = ({ own, open }: BoardIssue) => own && open;

/** A new card whose issue was just made. What someone changed on it meanwhile becomes a change to the issue, also its title, so it's never made twice. */
export function becomesIssue(board: Board, card: string, issue: { key: string; body: string; /** It was made with a size. */ sized: boolean }): Board {
  const draft = board.drafts.find((one) => draftKey(one) === card);
  const now = (key: string) => (key === card ? issue.key : key);
  const links = (keys: readonly string[]) => [...new Set(keys.map(now))];
  // Someone may have changed the issue itself already, for example after they gave the card another title. That stays.
  const had = board.changes[issue.key];
  const isNew = draft && draft.done && !issue.body.replaceAll("\r\n", "\n").includes(draft.done.replaceAll("\r\n", "\n"));
  const changes = Object.fromEntries(Object.entries(board.changes).map(([key, one]) => [key, one.blockedBy ? { ...one, blockedBy: links(one.blockedBy) } : one]));
  return {
    ...board,
    drafts: board.drafts.filter((one) => one !== draft).map((one) => ({ ...one, blockedBy: links(one.blockedBy) })),
    // What's the same on GitHub goes with the next look (settle).
    // An issue always has a place, so without one it goes to the Backlog.
    changes: draft ? { ...changes, [issue.key]: { title: draft.title, ...((draft.size || issue.sized) && { size: draft.size }), place: draft.place ?? "backlog", ...had, ...((isNew || had?.add) && { add: [isNew && draft.done, had?.add].filter(Boolean).join("\n") }), blockedBy: links([...draft.blockedBy, ...(had?.blockedBy ?? [])]) } } : changes,
    skipped: board.skipped.map((sign) => signNow(sign, now)),
    suggestions: board.suggestions.map((one) => (one.kind === "card" ? { ...one, blockedBy: links(one.blockedBy) } : one.kind === "link" ? { ...one, card: now(one.card), by: now(one.by) } : one.card === null ? one : { ...one, card: now(one.card) }) as Suggestion),
  };
}

/** Lets go of what GitHub has by now: a new card whose issue is there, and each change that was made. What's left of a card becomes a change to its issue. */
export function settle(board: Board, facts: Facts): Board {
  const made = new Map<string, string>();
  const changes: Board["changes"] = {};
  const drafts = board.drafts.filter((draft) => {
    const issue = facts.issues.find((one) => one.own && one.open && sameTitle(one.title, draft.title));
    if (!issue) return true;
    made.set(draftKey(draft), issue.key);
    // A new card without a size says nothing about the size that someone gave the issue.
    changes[issue.key] = { ...(draft.size && { size: draft.size }), ...(draft.place && { place: draft.place }), blockedBy: draft.blockedBy };
    return false;
  });
  const now = (key: string) => made.get(key) ?? key;
  const there = new Set([...drafts.map(draftKey), ...facts.issues.filter(({ open }) => open).map(({ key }) => key)]);
  const known = (keys: readonly string[], not: string) => [...new Set(keys.map(now))].filter((key) => key !== not && there.has(key));
  for (const [key, change] of Object.entries({ ...changes, ...board.changes })) {
    const issue = facts.issues.find((one) => one.key === key && one.own && one.open);
    delete changes[key];
    if (!issue) continue;
    const { title: name, size: how, place: at, blockedBy, add, close } = change;
    const links = known(blockedBy ?? [], key).filter((by) => !issue.blockedBy.includes(by));
    const placed = at && at !== "backlog" ? { ...at, member: canHave(at.member, facts) ? at.member : null } : at;
    const left = {
      ...(name !== undefined && !sameTitle(name, issue.title) && { title: name }),
      ...(how !== undefined && how !== issue.size && { size: how }),
      ...(placed !== undefined && (!samePlace(placed, placeOnGitHub(issue, facts)) || (placed === "backlog" && isWithInstructor(issue, facts))) && { place: placed }),
      ...(links.length > 0 && { blockedBy: links }),
      ...(add && { add }),
      ...(close && { close }),
    };
    if (Object.keys(left).length > 0) changes[key] = left;
  }
  // What a card waits for can be any open issue, but the AI only suggests something about a card of this board.
  const cards = new Set([...drafts.map(draftKey), ...facts.issues.filter(isOnBoard).map(({ key }) => key)]);
  const suggestions = board.suggestions.flatMap((one): Suggestion[] => {
    if (one.kind === "card") return [{ ...one, blockedBy: known(one.blockedBy, "") }];
    if (one.kind === "question" && one.card === null) return [one];
    if (!cards.has(now(one.card!))) return [];
    if (one.kind === "link") return there.has(now(one.by)) ? [{ ...one, card: now(one.card), by: now(one.by) }] : [];
    return [{ ...one, card: now(one.card!) } as Suggestion];
  });
  return {
    ...board,
    drafts: drafts.map((draft) => ({ ...draft, blockedBy: known(draft.blockedBy, draftKey(draft)), place: draft.place && draft.place !== "backlog" ? { ...draft.place, member: canHave(draft.place.member, facts) ? draft.place.member : null } : draft.place })),
    changes,
    suggestions,
    skipped: made.size === 0 ? board.skipped : board.skipped.map((sign) => signNow(sign, now)),
  };
}

export type Refused = { ok: false; gone: boolean; message: string };
const no = (message: string, gone = false): Refused => ({ ok: false, gone, message });
const GONE = no("That card isn't on the board anymore. Someone moved on with it, or it's done.", true);
const STALE = no("Someone else changed this card while you were writing. What you wrote is still here. Look at theirs first, then save again.");

/** What makes a suggestion the same one. A card is known by its title, because the rest of it can change. */
const signOf = (one: Suggestion | NewSuggestion) => JSON.stringify(one.kind === "card" ? [one.kind, one.title] : one.kind === "change" ? [one.kind, one.card, one.field, one.value] : one.kind === "link" ? [one.kind, one.card, one.by] : [one.kind, one.card, one.text]).toLowerCase();
/** The same one, after a new card in it became an issue. */
function signNow(sign: string, now: (key: string) => string): string {
  const [kind, ...parts] = JSON.parse(sign) as [Suggestion["kind"], ...(string | null)[]];
  // The first part is the card, and of a link the second one too.
  return kind === "card" ? sign : JSON.stringify([kind, ...parts.map((part, at) => (part !== null && (at === 0 || kind === "link") ? now(part) : part))]).toLowerCase();
}
/** What a suggestion about a card would change, as a step. */
function stepOf(one: Extract<Suggestion, { kind: "change" | "link" }>, facts: Facts, card: CardNow): Step {
  if (one.kind === "link") return { is: "link", card: one.card, by: one.by, on: true };
  const base = { is: "edit", card: one.card, rev: card.rev, title: card.title, text: card.text, size: card.size } as const;
  switch (one.field) {
    case "title": return { ...base, title: one.value };
    case "size": return { ...base, size: one.value as Size };
    case "text": return { ...base, text: [card.text, one.value].filter(Boolean).join("\n") };
    case "close": return { is: "close", card: one.card, on: true };
    case "week": return { is: "move", card: one.card, place: Number(one.value) === BACKLOG_WEEK ? "backlog" : { member: spotOf(card.place)?.member ?? null, week: Number(one.value) || lastWeek(facts) } };
  }
}

type CardNow = { rev: number; title: string; text: string; size: Size | null; place: Place; /** The instructor still has it, though it isn't in this sprint. */ live: boolean };
function cardNow(board: Board, facts: Facts, key: string): CardNow | null {
  const draft = board.drafts.find((one) => draftKey(one) === key);
  if (draft) return { ...draft, text: draft.done, live: false };
  const issue = facts.issues.find((one) => one.key === key);
  if (!issue || !isOnBoard(issue)) return null;
  const change = board.changes[key];
  const words = { title: change?.title ?? issue.title, text: change?.add ?? "", size: change?.size !== undefined ? change.size : issue.size };
  return { rev: digest(words), ...words, place: change?.place !== undefined ? change.place : placeOnGitHub(issue, facts), live: change?.place === undefined && isWithInstructor(issue, facts) && spotOf(placeOnGitHub(issue, facts)) === null };
}

/** The title on GitHub, and the one that it gets. */
const titlesOf = ({ changes }: Board, { key, title: name }: BoardIssue) => [name, changes[key]?.title ?? name];

/** Takes one step, or says why not. */
export function takeStep(before: Board, step: Step, facts: Facts): { ok: true; board: Board } | Refused {
  const board = settle(before, facts);
  const done = (more: Partial<Board>) => ({ ok: true, board: settle({ ...board, ...more }, facts) }) as const;
  const taken = (name: string, not: string) => board.drafts.some((one) => draftKey(one) !== not && sameTitle(one.title, name)) || facts.issues.some((one) => one.own && one.open && one.key !== not && titlesOf(board, one).some((each) => sameTitle(each, name)));
  const TAKEN = no("There's a card or an open issue with that title already.");
  const add = (card: Omit<Draft, "id" | "rev" | "type">, more: Partial<Board> = {}) => {
    if (board.drafts.length >= MAX_DRAFTS) return no(`The board has room for ${MAX_DRAFTS} new cards. Take one off first.`);
    if (taken(card.title, "")) return TAKEN;
    return done({ ...more, next: board.next + 1, drafts: [...board.drafts, { ...card, place: fits(card.place, card.size, facts), type: TYPES[0], id: board.next, rev: 1 }] });
  };
  /** Changes a card, wherever it's from. */
  const change = (key: string, { title: name, text: words, size: how, place: at, close, blockedBy, type }: { title?: string; text?: string; size?: Size | null; place?: Place; close?: boolean; blockedBy?: string[]; type?: Draft["type"] }, more: Partial<Board> = {}) => {
    const card = cardNow(board, facts, key);
    if (!card) return GONE;
    if (name !== undefined && taken(name, key)) return TAKEN;
    if (words !== undefined && words.length > MAX_DONE) return no("There's no room for that on the card. Shorten what's there first.");
    const size_ = how === undefined ? card.size : how;
    const next = fits(at === undefined ? card.place : at, size_, facts);
    const moves = !samePlace(next, card.place) || (at === "backlog" && card.live);
    if (isDraft(key)) {
      // Moving a card, or what it waits for, doesn't get in the way of someone who's writing on it.
      const written = name !== undefined || words !== undefined || how !== undefined || type !== undefined ? 1 : 0;
      return done({ ...more, drafts: board.drafts.map((one) => (draftKey(one) !== key ? one : { ...one, title: name ?? one.title, done: words ?? one.done, type: type ?? one.type, size: size_, place: next, blockedBy: blockedBy ?? one.blockedBy, rev: one.rev + written })) });
    }
    const had = board.changes[key];
    if (!had && Object.keys(board.changes).length >= MAX_CHANGES) return no("There are a lot of changes on the board that aren't on GitHub. Make those first.");
    const { add: _add, close: _close, ...rest }: Change = had ?? {};
    const words_ = words ?? had?.add;
    const closes = close ?? had?.close ?? false;
    return done({ ...more, changes: { ...board.changes, [key]: { ...rest, ...(name !== undefined && { title: name }), ...(how !== undefined && { size: how }), ...(moves && { place: next }), ...(blockedBy && { blockedBy }), ...(words_ && { add: words_ }), ...(closes && { close: true as const }) } } });
  };
  const linksOf = (key: string) => (isDraft(key) ? board.drafts.find((one) => draftKey(one) === key)?.blockedBy : board.changes[key]?.blockedBy) ?? [];

  switch (step.is) {
    case "add": return add({ title: step.title, done: step.done, size: null, place: null, blockedBy: [] });
    case "edit": {
      const card = cardNow(board, facts, step.card);
      if (!card) return GONE;
      if (card.rev !== step.rev) return STALE;
      return change(step.card, { title: step.title, text: step.text, size: step.size, type: step.type });
    }
    case "move": {
      const { place: to } = step;
      const issue = to === null && facts.issues.find(({ key }) => key === step.card);
      if (issue && placeOnGitHub(issue, facts) !== null) return no("That one is on GitHub, so it has a week or it's in the Backlog.");
      if (to === "backlog") return change(step.card, { place: to });
      if (to && !facts.weeks.some(({ week }) => week === to.week)) return no("That week isn't in this sprint.");
      if (to?.member && !canHave(to.member, facts)) return no(to.member === INSTRUCTOR ? "Live coding isn't there for your team. It takes a class, and a public repo with CTP's GitHub app." : "They aren't on the team anymore.");
      return change(step.card, { place: to });
    }
    case "size": return change(step.card, { size: step.size });
    case "link": {
      const { card, by, on } = step;
      const there = isDraft(by) ? board.drafts.some((one) => draftKey(one) === by) : facts.issues.some((one) => one.key === by && one.open);
      if (card === by || (on && !there)) return on ? GONE : done({});
      if (on && waitsFor(board, facts, by).has(card)) return no("That one waits for this card already, so they'd wait for each other.");
      if (on && !linksOf(card).includes(by) && linksOf(card).length >= MAX_LINKS) return no(`A card can wait for ${MAX_LINKS} others here. Take one off first.`);
      return change(card, { blockedBy: on ? [...new Set([...linksOf(card), by])] : linksOf(card).filter((one) => one !== by) });
    }
    case "close": return isDraft(step.card) ? GONE : change(step.card, { close: step.on });
    case "undo": {
      if (isDraft(step.card)) return done({ drafts: board.drafts.filter((one) => draftKey(one) !== step.card) });
      const { [step.card]: _gone, ...changes } = board.changes;
      return done({ changes });
    }
    case "skip": {
      const one = board.suggestions.find(({ id: which }) => which === step.suggestion);
      return done({ suggestions: board.suggestions.filter((each) => each !== one), skipped: one ? [...board.skipped, signOf(one)].slice(-MAX_SKIPPED) : board.skipped });
    }
    case "accept": {
      const one = board.suggestions.find(({ id: which }) => which === step.suggestion);
      if (!one) return no("Someone answered that already.", true);
      const rest = { suggestions: board.suggestions.filter((each) => each !== one) };
      if (one.kind === "card") return add({ title: one.title, done: one.done, size: one.size, place: one.week === BACKLOG_WEEK ? "backlog" : one.week !== null && facts.weeks.some(({ week }) => week === one.week) ? { member: null, week: one.week } : null, blockedBy: one.blockedBy }, rest);
      if (one.kind === "question") {
        if (!step.answer) return no("Write an answer first.");
        const card = one.card === null ? null : cardNow(board, facts, one.card);
        if (!card) return GONE;
        const words = [card.text, `${one.text} ${step.answer}`].filter(Boolean).join("\n");
        return change(one.card!, { text: words }, rest);
      }
      const card = cardNow(board, facts, one.card);
      if (!card) return GONE;
      const next = takeStep({ ...board, ...rest }, stepOf(one, facts, card), facts);
      return next;
    }
  }
}

/** What a card waits for, also through others. */
function waitsFor(board: Board, facts: Facts, key: string): Set<string> {
  const direct = (one: string) => [...(isDraft(one) ? (board.drafts.find((draft) => draftKey(draft) === one)?.blockedBy ?? []) : [...(facts.issues.find((issue) => issue.key === one)?.blockedBy ?? []), ...(board.changes[one]?.blockedBy ?? [])])];
  const found = new Set<string>();
  const next = direct(key);
  while (next.length > 0) {
    const one = next.pop()!;
    if (!found.has(one)) next.push(...direct(one));
    found.add(one);
  }
  return found;
}

/** Puts what the AI suggests on the list: nothing that's there, that the team skipped, or that would change nothing. */
export function suggest(before: Board, more: readonly NewSuggestion[], facts: Facts): { board: Board; added: number } {
  const board = settle(before, facts);
  const known = new Set([...board.suggestions.map(signOf), ...board.skipped]);
  const titles = [...board.drafts.map((one) => one.title), ...facts.issues.filter(({ open }) => open).flatMap((one) => titlesOf(board, one)), ...board.suggestions.flatMap((one) => (one.kind === "card" ? [one.title] : []))];
  let { next } = board;
  const added: Suggestion[] = [];
  for (const one of more) {
    if (known.has(signOf(one))) continue;
    if (one.kind === "card") {
      if (titles.some((there) => sameTitle(there, one.title) || likeness(there, one.title) >= 0.9)) continue;
      titles.push(one.title);
    } else if (one.kind !== "question") {
      const card = cardNow(board, facts, one.card);
      if (!card) continue;
      const after = takeStep(board, stepOf({ ...one, id: next }, facts, card), facts);
      if (!after.ok || JSON.stringify(contentOf(after.board)) === JSON.stringify(contentOf(board))) continue;
    } else if (one.card !== null && !cardNow(board, facts, one.card)) continue;
    known.add(signOf(one));
    added.push({ ...one, id: next } as Suggestion);
    next += 1;
  }
  const settled = settle({ ...board, next, suggestions: [...board.suggestions, ...added].slice(-MAX_SUGGESTIONS) }, facts);
  return { board: settled, added: added.length };
}
/** Without the counters. */
const contentOf = ({ drafts, changes }: Board) => [drafts.map(({ rev: _rev, ...one }) => one), changes];

export type CardLink = { key: string; title: string; /** Null for a card that isn't on GitHub yet. */ url: string | null; team: string | null; /** It's only on the board, so it can be taken off here. */ here: boolean };
export type Card = {
  key: string;
  title: string;
  /** Its page on GitHub. Null for a new card. */
  url: string | null;
  number: number | null;
  /** What's true when it's done. For an issue, only what the team adds to it. */
  text: string;
  type: Draft["type"] | null;
  size: Size | null;
  place: Place;
  /** It can go back to the cards that nobody sorted yet. */
  unsorted: boolean;
  /** It takes the whole sprint. */
  whole: boolean;
  /** Others on the team that GitHub has on it. */
  with: string[];
  blockedBy: CardLink[];
  /** It was for live coding, and isn't in this sprint. */
  live: boolean;
  /** The sprint it's left from. */
  carried: number | null;
  /** What isn't on GitHub yet, in words. */
  changes: string[];
  closes: boolean;
  /** It can't be done in time as it is. */
  clash: boolean;
  rev: number;
};
export type SuggestionView = { id: number; kind: Suggestion["kind"]; /** What it says, in one sentence. */ text: string; more: string; /** The card it's about. */ card: string | null };
export type BoardView = { cards: Card[]; suggestions: SuggestionView[]; warnings: Line[]; points: Record<string, number>; /** Features of this sprint that are done already. */ done: number };

const sizeName = (how: Size | null) => (how ? SIZES[how].name.toLowerCase() : "no size");
export function viewOf(before: Board, facts: Facts): BoardView {
  const board = settle(before, facts);
  const nameOf = (member: string | null) => member === INSTRUCTOR ? "live coding" : facts.members.find(({ id: one }) => one === member)?.name ?? "nobody yet";
  const last = lastWeek(facts);
  const issueOf = (key: string) => facts.issues.find((one) => one.key === key);
  const titleOf = (key: string) => board.drafts.find((one) => draftKey(one) === key)?.title ?? board.changes[key]?.title ?? issueOf(key)?.title ?? "a card";
  const link = (key: string, here: boolean): CardLink => {
    const issue = issueOf(key);
    return { key, title: titleOf(key), url: issue?.url ?? null, team: issue && issue.team.id !== facts.team.id ? issue.team.name : null, here };
  };
  const base = [
    ...board.drafts.map((draft) => ({ key: draftKey(draft), title: draft.title, url: null, number: null, text: draft.done, type: draft.type, size: draft.size, place: draft.place, unsorted: true, with: [] as string[], live: false, blockedBy: draft.blockedBy.map((by) => link(by, true)), carried: null, changes: [] as string[], closes: false, rev: draft.rev })),
    ...facts.issues.filter(isOnBoard).map((issue) => {
      const change = board.changes[issue.key];
      const now = cardNow(board, facts, issue.key)!;
      const home = placeOnGitHub(issue, facts);
      const [at, was] = [spotOf(now.place), spotOf(home)];
      const gone = change?.place !== undefined && at?.member !== was?.member && was?.member;
      const toBacklog = change?.place === "backlog";
      return {
        key: issue.key,
        title: now.title,
        url: issue.url,
        number: issue.number,
        text: now.text,
        type: null,
        size: now.size,
        place: now.place,
        unsorted: home === null,
        with: toBacklog || at?.member === INSTRUCTOR ? [] : doers(issue, facts).filter(({ id: one }) => one !== at?.member && one !== gone).map(({ name }) => name),
        live: now.live,
        blockedBy: [...issue.blockedBy.map((by) => link(by, false)), ...(change?.blockedBy ?? []).map((by) => link(by, true))],
        carried: issue.week !== null && issue.week < facts.weeks[0]!.week ? facts.sprintOf(issue.week) : (issue.carried ?? null),
        changes: change
          ? [
              change.close && "Close it as not planned",
              change.title !== undefined && `Title: it's “${issue.title}” now`,
              change.size !== undefined && `Size: from ${sizeName(issue.size)} to ${sizeName(change.size)}`,
              toBacklog && (isWithInstructor(issue, facts) ? "Into the Backlog, and not for live coding anymore" : "Into the Backlog, without a week or a person"),
              change.place !== undefined && at && at.week !== was?.week && `Week ${at.week}`,
              change.place !== undefined && at && at.member !== (was?.member ?? doers(issue, facts)[0]?.id ?? null) && `For ${nameOf(at.member)}`,
              change.add !== undefined && "Add words at the end",
              ...(change.blockedBy ?? []).map((by) => `Blocked by “${titleOf(by)}”`),
            ].filter((one): one is string => typeof one === "string")
          : [],
        closes: change?.close === true,
        rev: now.rev,
      };
    }),
  ];

  // The same rule as on the chart and on both teams' plans (lib/team-plan/clashes.ts).
  const dueOf = (at: Place) => facts.weeks.find(({ week }) => week === spotOf(at)?.week)?.due ?? null;
  const waits = base.filter(({ closes }) => !closes).flatMap((card) => card.blockedBy.flatMap((by): Wait[] => {
    const other = base.find(({ key }) => key === by.key);
    if (other?.closes) return [];
    const issue = issueOf(by.key);
    const team = issue?.team ?? facts.team;
    // One left from before is late only while it stays there. On the board it can have a new week.
    const isLeft = issue !== undefined && issue.week !== null && issue.week < facts.weeks[0]!.week;
    const due = other?.place === "backlog" ? null : other ? (dueOf(other.place) ?? (isLeft ? issue.due : null)) : (issue?.due ?? null);
    return [{ blocked: { id: card.key, title: card.title, url: card.url ?? "", team: facts.team.name, teamId: facts.team.id, due: dueOf(card.place) }, by: { is: "feature", id: by.key, title: by.title, url: by.url ?? "", team: team.name, teamId: team.id, due, state: due && due <= facts.now ? "late" : "open" } }];
  }));
  const clashes = inOrder(waits).flatMap((wait) => { const line = clashLine(wait, facts.team.id); return line && onFeature(wait) ? [{ line: { ...line, parts: line.parts.map((part) => (part.url === "" ? { text: part.text } : part)) }, blocked: wait.blocked.id }] : []; });
  const inTheWay = new Set(clashes.map(({ blocked }) => blocked));

  const points: Record<string, number> = {};
  for (const { place, size: how, closes } of base) {
    const member = spotOf(place)?.member;
    if (member && member !== INSTRUCTOR && !closes) points[member] = (points[member] ?? 0) + pointsOf(how);
  }
  return {
    // What's left from before comes first, so nobody forgets it.
    cards: base.map((card) => ({ ...card, whole: card.size === "large" && spotOf(card.place)?.week === last && facts.weeks.length > 1, clash: inTheWay.has(card.key) })).sort((a, b) => Number(b.carried !== null) - Number(a.carried !== null)),
    suggestions: board.suggestions.map((one) => suggestionView(one, titleOf)),
    warnings: clashes.map(({ line }) => line),
    points,
    done: facts.issues.filter(({ own, open, week }) => own && !open && facts.weeks.some((each) => each.week === week)).length,
  };
}

function suggestionView(one: Suggestion, titleOf: (key: string) => string): SuggestionView {
  const { id: which, kind } = one;
  const view = (words: string, more: string, card: string | null) => ({ id: which, kind, text: words, more, card });
  if (one.kind === "card") return view(one.title, [one.done, [one.size && SIZES[one.size].name, one.week !== null && (one.week === BACKLOG_WEEK ? "Backlog" : `Week ${one.week}`), one.blockedBy.length > 0 && `Blocked by ${one.blockedBy.map((by) => `“${titleOf(by)}”`).join(", ")}`].filter(Boolean).join(" · ")].filter(Boolean).join("\n"), null);
  if (one.kind === "question") return view(one.text, "", one.card);
  if (one.kind === "link") return view(`“${titleOf(one.card)}” waits for “${titleOf(one.by)}”`, "", one.card);
  const name = `“${titleOf(one.card)}”`;
  const words = {
    title: () => `Call ${name} “${one.value}”`,
    size: () => `Make ${name} ${sizeName(one.value as Size)}`,
    week: () => (Number(one.value) === BACKLOG_WEEK ? `Move ${name} to the Backlog` : `Move ${name} to Week ${one.value}`),
    text: () => `Add to ${name}`,
    close: () => `Close ${name} as not planned`,
  }[one.field]();
  return view(words, one.field === "text" || one.field === "close" ? one.value : "", one.card);
}
