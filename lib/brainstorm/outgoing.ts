// What Publish sends to a team's repo (docs/brainstorm.md): the list that's made from the board, the rules for its words, and what each change does to
// an issue as it is now. Everything here is decided before anything is sent. Pure.

import { createHash } from "node:crypto";
import { z } from "zod";

import type { IssueNow, IssueWrite } from "../github/write";
import { INSTRUCTOR, isLive, LIVE } from "../team-plan/live";
import { SIZES, sizeLabel, type Size } from "../team-plan/sizes";
import { spotOf, type Board, type BoardIssue, type Facts } from "./board";

/** One change a second, so this is also about how many seconds a press takes. */
export const MOST_AT_ONCE = 30;
const MAX_BODY = 60_000;

const CARRIED = /^carried over: sprint (\d{1,2})$/;
export const carriedLabel = (sprint: number) => `carried over: sprint ${sprint}`;
/** The latest sprint that an issue is left from, by its labels. */
export const carriedFrom = (labels: readonly string[]): number | null => labels.reduce<number | null>((latest, label) => Math.max(latest ?? 0, Number(CARRIED.exec(label.toLowerCase())?.[1] ?? 0)) || null, null);

/** The only labels that Publish makes. The ones of this repo are in .github/labels.json. */
export function newLabel(name: string): { name: string; color: string; description: string } | null {
  const kinds: Record<string, [string, string]> = { "type: feature": ["1d76db", "New behaviour for users"], "type: bug": ["d73a4a", "Something does not work as described"], "type: chore": ["c5def5", "Tooling, refactors, dependencies"], "type: docs": ["0075ca", "Documentation only"], "size: small": ["c2e0c6", `${SIZES.small.points} point`], "size: medium": ["7fc98a", `${SIZES.medium.points} points`], "size: large": ["2f8f46", `${SIZES.large.points} points. The whole sprint`] };
  const [color, description] = kinds[name] ?? (name === LIVE ? ["bfdadc", "For the instructor to code live in class"] : CARRIED.test(name) ? ["fbca04", "Planned for that sprint and not done in it"] : []);
  return color && description ? { name, color, description } : null;
}

const EMOJI = /\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*(?:\u200d\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}]*)*/gu;
const UNSEEN = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
/** Why some words can't go out, or null. They're plain text: whoever reads the preview has seen everything that's in the issue. */
export function problemIn(words: string, isTitle = false): string | null {
  const text = words.replace(EMOJI, "").replaceAll("\r\n", "\n");
  if (UNSEEN.test(isTitle ? text : text.replace(/[\n\t]/g, ""))) return isTitle && /[\n\r\t]/.test(text) ? "Its title has to fit on one line." : "It has a character that nobody can see. Type that part again.";
  if (/<[a-z/!?]|&(?:#|[a-z][a-z0-9]*;)/i.test(text)) return "It has something like HTML in it. Write it in words.";
  if (/[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\bmailto:|\]\s*[([:]/i.test(text)) return "It has a link or a picture in it. Add that on GitHub.";
  if (/@[a-z0-9]/i.test(text)) return "It has an @ in it, which can send someone a message on GitHub. Take it out.";
  if (/#\d|\bgh-\d|\b[0-9a-f]{7,40}\b(?<=\d[0-9a-f]*)(?<=[a-f][0-9a-f]*)/i.test(text)) return "It has the number of an issue or a commit in it. Use “waits for” on the card, or say it in words.";
  return null;
}

const person = z.object({ member: z.string(), name: z.string(), accountId: z.string().nullable() });
const result = z.object({ is: z.enum(["waiting", "sending", "done", "skipped", "unknown"]), note: z.string().optional(), url: z.string().optional(), number: z.number().optional() });
const target = z.union([z.object({ card: z.string() }), z.object({ repoId: z.string(), repo: z.string(), number: z.number() })]);
/** What the issue was when they looked. Of its text only a fingerprint. */
const seen = z.object({ title: z.string(), labels: z.array(z.string()), milestone: z.number().nullable(), assignees: z.array(z.string()), body: z.string() });
const itemSchema = z.discriminatedUnion("is", [
  z.object({ is: z.literal("label"), name: z.string(), result }),
  z.object({ is: z.literal("milestone"), week: z.number(), result }),
  z.object({ is: z.literal("new"), card: z.string(), title: z.string(), body: z.string(), mark: z.string(), labels: z.array(z.string()), /** Null in the Backlog. */ week: z.number().nullable(), who: person.nullable(), result }),
  z.object({
    is: z.literal("change"), card: z.string(), number: z.number(), title: z.string(), seen,
    set: z.object({ title: z.string().optional(), size: z.enum(["small", "medium", "large"]).nullable().optional(), week: z.number().nullable().optional(), who: person.nullable().optional(), /** Who on the team doesn't have it anymore, by GitHub's number for them. */ instead: z.array(z.string()).optional(), /** Their names. */ off: z.array(z.string()).optional(), add: z.string().optional(), /** Whether it's for live coding from now on. */ live: z.boolean().optional(), carried: z.number().optional(), close: z.literal(true).optional() }),
    result,
  }),
  z.object({ is: z.literal("take"), card: z.string(), number: z.number(), title: z.string(), /** Who gets it: the team's own label, as GitHub writes it, and the one who asked. */ team: z.string(), label: z.string(), who: person, /** The other team that has it, and its labels that are on it, and which of its open issues wait for this one. Null when no team does. */ from: z.object({ id: z.string(), name: z.string(), labels: z.array(z.string()), waits: z.array(z.string()).default([]) }).nullish().transform((from) => from ?? null), result }),
  z.object({ is: z.literal("link"), card: z.string(), title: z.string(), on: target, by: target, byTitle: z.string(), result }),
]);
export type Item = z.infer<typeof itemSchema>;
export type NewItem = Extract<Item, { is: "new" }>;
export type ChangeItem = Extract<Item, { is: "change" }>;
export type Seen = z.infer<typeof seen>;
export const readItems = (value: unknown): Item[] => z.array(itemSchema).safeParse(value).data ?? [];

/** Whether two lists would do the same, by the same state of GitHub. Each new issue has another mark with each list, and that's no difference. */
export function sameList(one: readonly Item[], other: readonly Item[]): boolean {
  // Both come out of the same reader, because the database gives the parts of an item in another order.
  const said = (items: readonly Item[]) => JSON.stringify(readItems(items).map((item) => (item.is === "new" ? { ...item, mark: "", body: item.body.replaceAll(item.mark, "") } : item)));
  return one.length === other.length && said(one) === said(other);
}

const lower = (labels: readonly string[]) => labels.map((label) => label.toLowerCase()).sort();
export const seenOf = (issue: IssueNow): Seen => ({ title: issue.title, labels: lower(issue.labels), milestone: issue.milestone, assignees: issue.assignees.map(({ id }) => id).sort(), body: createHash("sha256").update(issue.body).digest("hex") });
/** What someone changed on GitHub since then, in words. Empty when it's the same. */
export function changedSince(before: Seen, issue: IssueNow): string[] {
  const now = seenOf(issue);
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  return [
    before.title !== now.title && `its title is “${now.title}” now`,
    !same(before.labels, now.labels) && `its labels are ${now.labels.join(", ") || "gone"} now`,
    before.milestone !== now.milestone && "it has another milestone",
    !same(before.assignees, now.assignees) && "someone else is assigned",
    before.body !== now.body && "its text is different",
  ].filter((one): one is string => typeof one === "string");
}

/** Why this team can't change an issue, or null. By what GitHub says right now, and never only by what we kept. */
export function notTheirs(issue: IssueNow, own: readonly string[], others: readonly string[]): string | null {
  const labels = lower(issue.labels);
  if (issue.pull) return "That's a pull request.";
  if (issue.state !== "open") return "It's closed on GitHub.";
  if (own.length > 0 && !labels.some((label) => own.includes(label))) return "It doesn't have your team's label on GitHub.";
  if (labels.some((label) => others.includes(label))) return "It has another team's label on GitHub.";
  return null;
}

const isSize = (label: string) => /^size: (small|medium|large)$/i.test(label);
/** What goes under the issue's own words. */
export const addition = (sprint: number, words: string) => `## Added in the planning for Sprint ${sprint}\n\n${words}`;
export const bodyWith = (body: string, sprint: number, words: string) => [body.trimEnd(), addition(sprint, words)].filter(Boolean).join("\n\n");

/** The one request that makes a change. Everything it doesn't say stays as it is. */
export function writeOf({ set }: ChangeItem, issue: IssueNow, { sprint, milestone, login }: { sprint: number; milestone: number | null; login: string | null }): IssueWrite {
  if (set.close) return { state: "closed", state_reason: "not_planned" };
  const kept = [...(set.size === undefined ? issue.labels : [...issue.labels.filter((label) => !isSize(label)), ...(set.size ? [sizeLabel(set.size)] : [])]), ...(set.carried !== undefined && !issue.labels.some((label) => label.toLowerCase() === carriedLabel(set.carried!)) ? [carriedLabel(set.carried)] : [])];
  const labels = [...(set.live === undefined ? kept : kept.filter((label) => !isLive([label]))), ...(set.live ? [LIVE] : [])];
  const stay = issue.assignees.filter(({ id }) => !set.instead?.includes(id)).map((one) => one.login);
  return {
    ...(set.title !== undefined && { title: set.title }),
    ...((set.size !== undefined || set.carried !== undefined || set.live !== undefined) && { labels }),
    ...(set.week !== undefined && { milestone }),
    ...((set.instead !== undefined || login !== null) && { assignees: [...new Set([...stay, ...(login ? [login] : [])])] }),
    ...(set.add !== undefined && { body: bodyWith(issue.body, sprint, set.add) }),
  };
}
/** Whether an issue is the way that a change would have made it, for when GitHub's answer got lost. */
export function isMade(write: IssueWrite, issue: IssueNow): boolean {
  const same = (a: readonly string[], b: readonly string[]) => JSON.stringify(lower(a)) === JSON.stringify(lower(b));
  return (write.state === undefined || issue.state === write.state) && (write.state_reason === undefined || !issue.state_reason || issue.state_reason === write.state_reason) && (write.title === undefined || issue.title === write.title) && (write.body === undefined || issue.body === write.body) && (write.labels === undefined || same(write.labels, issue.labels)) && (write.milestone === undefined || issue.milestone === write.milestone) && (write.assignees === undefined || same(write.assignees, issue.assignees.map(({ login }) => login)));
}

export type OnGitHub = { issues: ReadonlyMap<number, IssueNow | null>; labels: readonly string[]; milestones: readonly { number: number; week: number }[] };
export type LeftOut = { title: string; why: string };
type Team = { /** Its labels in a repo that teams share. */ own: readonly string[]; others: readonly string[]; repoId: string; /** The labels of this repo come from a file, so Publish makes none there. */ fixedLabels: boolean; /** It's for the plan of a sprint, so an issue from an earlier one gets no label that says so. */ picks?: boolean; /** It's for one new issue, which is on no board. */ alone?: boolean };

const WAITING = { is: "waiting" } as const;
const repoOf = (key: string) => key.slice(0, key.lastIndexOf("#"));

/** The issues that the list needs to look at first. */
export const toLookAt = (board: Board, facts: Facts): number[] => Object.keys(board.changes).flatMap((key) => facts.issues.find((issue) => issue.key === key)?.number ?? []);

/** Everything on the board that GitHub doesn't have, as single changes in the order they're made, and what stays on the board with the reason. */
export function makeList(board: Board, facts: Facts, sprint: number, team: Team, gitHub: OnGitHub, newMark: () => string): { items: Item[]; left: LeftOut[] } {
  const left: LeftOut[] = [];
  /** Cards that something is wrong with, so nothing of them goes out. */
  const stays = new Set<string>();
  const there = new Set(lower(gitHub.labels));
  const [labels, weeks] = [new Set<string>(), new Set<number>()];
  const cards: (NewItem | ChangeItem)[] = [];
  const personOf = (member: string | null) => { const one = facts.members.find(({ id }) => id === member); return one ? { member: one.id, name: one.name, accountId: one.gitHubIds[0] ?? null } : null; };
  /** Null when all of them are there or can be made. */
  const missing = (names: readonly string[]): string | null => {
    const gone = names.filter((name) => !there.has(name) && (team.fixedLabels || newLabel(name) === null));
    return gone.length === 0 ? null : `The repo doesn't have the label ${gone.map((name) => `“${name}”`).join(" and ")}. ${team.fixedLabels && gone.every((name) => newLabel(name)) ? "It goes in .github/labels.json, with a pull request." : "Make it on GitHub first."}`;
  };
  const need = (names: readonly string[], week: number | null | undefined) => {
    for (const name of names) if (!there.has(name)) labels.add(name);
    if (typeof week === "number" && !gitHub.milestones.some((one) => one.week === week)) weeks.add(week);
  };

  for (const draft of board.drafts) {
    const names = [draft.type, ...(draft.size ? [sizeLabel(draft.size)] : []), ...(spotOf(draft.place)?.member === INSTRUCTOR ? [LIVE] : []), ...team.own];
    const why = draft.place === null ? "It has no place yet. Give it a week, or put it in the Backlog." : (problemIn(draft.title, true) ?? problemIn(draft.done) ?? missing(names));
    if (why !== null) { left.push({ title: draft.title, why }); stays.add(`d${draft.id}`); continue; }
    const at = spotOf(draft.place);
    need(names, at?.week);
    const mark = newMark();
    cards.push({ is: "new", card: `d${draft.id}`, title: draft.title, body: [draft.done && `## Done when\n\n${draft.done}`, `${team.alone ? "Added" : "From the team's board"} on CTP's platform (${mark})`].filter(Boolean).join("\n\n"), mark, labels: names, week: at?.week ?? null, who: personOf(at?.member ?? null), result: WAITING });
  }
  for (const [key, change] of Object.entries(board.changes)) {
    const issue = facts.issues.find((one) => one.key === key)!;
    const now = gitHub.issues.get(issue.number) ?? null;
    const { carried, ...rest } = setOf(change, issue, facts, sprint, now, gitHub.milestones);
    const set: ChangeItem["set"] = team.picks || carried === undefined ? rest : { ...rest, carried };
    if (Object.keys(set).length === 0) {
      if (change.add) left.push({ title: issue.title, why: "GitHub has the words you added already. Undo the changes on the card." });
      continue;
    }
    const names = set.close ? [] : [...(set.size ? [sizeLabel(set.size)] : []), ...(set.carried !== undefined ? [carriedLabel(set.carried)] : []), ...(set.live ? [LIVE] : [])];
    const why = now === null ? "We can't find it on GitHub now." : (notTheirs(now, team.own, team.others) ?? (set.title !== undefined ? problemIn(set.title, true) : null) ?? (set.add !== undefined ? problemIn(set.add) : null) ?? missing(names) ?? (set.add !== undefined && bodyWith(now.body, sprint, set.add).length > MAX_BODY ? "Its text on GitHub is too long to add something." : null));
    if (why !== null) { left.push({ title: issue.title, why }); stays.add(key); continue; }
    need(names, set.week);
    cards.push({ is: "change", card: key, number: issue.number, title: issue.title, seen: seenOf(now!), set, result: WAITING });
  }

  const links = [...board.drafts.map((draft) => ({ card: `d${draft.id}`, title: draft.title, blockedBy: draft.blockedBy })), ...Object.entries(board.changes).filter(([, { close }]) => !close).map(([card, { blockedBy = [] }]) => ({ card, title: facts.issues.find(({ key }) => key === card)!.title, blockedBy }))].flatMap(({ card, title, blockedBy }) => blockedBy.flatMap((by): Item[] => {
    const at = (key: string) => {
      if (key.startsWith("d")) return cards.some((one) => one.card === key) ? { card: key } : null;
      const issue = facts.issues.find((one) => one.key === key);
      return issue ? { repoId: repoOf(key), repo: issue.url.replace(/^https:\/\/github\.com\//, "").replace(/\/issues\/\d+$/, "").toLowerCase(), number: issue.number } : null;
    };
    const [on, waitsFor] = [at(card), at(by)];
    // It stays on the board with the card that stays there.
    if (!on || !waitsFor || stays.has(card)) return [];
    return [{ is: "link", card, title, on, by: waitsFor, byTitle: board.drafts.find(({ id }) => `d${id}` === by)?.title ?? facts.issues.find(({ key }) => key === by)!.title, result: WAITING }];
  }));
  const items: Item[] = [...[...labels].map((name): Item => ({ is: "label", name, result: WAITING })), ...[...weeks].sort((a, b) => a - b).map((week): Item => ({ is: "milestone", week, result: WAITING })), ...cards, ...links];
  if (items.length > MOST_AT_ONCE) left.push({ title: `${items.length - MOST_AT_ONCE} more changes`, why: `One press makes up to ${MOST_AT_ONCE}. Press again for the rest.` });
  return { items: items.slice(0, MOST_AT_ONCE), left };
}

/** What's different from the issue as GitHub has it now. */
function setOf({ title, size, place, add, close }: Board["changes"][string], issue: BoardIssue, facts: Facts, sprint: number, now: IssueNow | null, milestones: OnGitHub["milestones"]): ChangeItem["set"] {
  if (close) return { close: true };
  const on = facts.members.filter(({ gitHubIds }) => gitHubIds.some((id) => (now ? now.assignees.map((one) => one.id) : issue.assigneeIds).includes(id)));
  // Where the card was, the way the board says it (placeOnGitHub).
  const was = facts.weeks.some(({ week }) => week === issue.week) ? (on[0] ?? null) : null;
  const at = spotOf(place ?? null);
  const next = at ? (facts.members.find(({ id }) => id === at.member) ?? null) : null;
  const live = at?.member === INSTRUCTOR;
  const hasLive = now ? isLive(now.labels) : issue.live === true;
  // Nobody on the team does what's in the Backlog, or what their instructor does.
  const off = place === "backlog" || live ? on : at && was && was !== next ? [was] : [];
  const gone = off.flatMap(({ gitHubIds }) => gitHubIds).filter((id) => (now ? now.assignees.some((one) => one.id === id) : issue.assigneeIds.includes(id)));
  // The milestone it has on GitHub right now, which we may not have heard of yet.
  const week = now === null ? issue.week : now.milestone === null ? null : milestones.find(({ number }) => number === now.milestone)?.week;
  const hasWords = add !== undefined && now !== null && now.body.replaceAll("\r\n", "\n").includes(addition(sprint, add));
  const from = facts.weeks[0]!.week;
  return {
    ...(title !== undefined && { title }),
    ...(size !== undefined && { size: size as Size | null }),
    ...(place !== undefined && {
      ...((at?.week ?? null) !== week && { week: at?.week ?? null }),
      ...(next && !on.includes(next) && { who: { member: next.id, name: next.name, accountId: next.gitHubIds[0] ?? null } }),
      ...(gone.length > 0 && { instead: gone, off: off.map(({ name }) => name), ...(!next && !live && { who: null }) }),
      ...(live !== hasLive && { live }),
      ...(place && issue.week !== null && issue.week < from && { carried: facts.sprintOf(issue.week) }),
    }),
    ...(add && !hasWords && { add }),
  };
}

export type PublishList = { is: "list"; /** Empty when there's nothing to send. */ id: string; repo: string; rows: Row[]; left: LeftOut[]; /** Who gets assigned, by name. */ people: string[] };
export type Published = { is: "published"; rows: Row[] };
/** One row of the list on the page. */
export type Row = { is: Item["is"]; title: string; url: string | null; /** What it does, in words. */ does: string[]; /** Words that go out. */ text: string | null; /** What the issue says on GitHub now, while someone looks at the list. */ before: string | null; /** The team that they take it from. */ from?: string | null; /** The issues of that team that wait for it, by title. */ waits?: string[]; result: Item["result"] };
const FOR_LIVE = "Your instructor codes it in class";
export function rowsOf(items: readonly Item[], sprint: number, repoUrl: string, bodies: ReadonlyMap<number, string> = new Map()): Row[] {
  return items.map((item): Row => {
    const base = { is: item.is, url: item.result.url ?? null, text: null, before: null, result: item.result };
    const whom = (who: { name: string; accountId: string | null } | null) => (who === null ? "For nobody yet" : who.accountId === null ? `For ${who.name}, who has no GitHub account here, so nobody gets assigned` : `Assigned to ${who.name}`);
    switch (item.is) {
      case "label": return { ...base, title: `The label “${item.name}”`, does: [`Makes it in the repo, and says about it: “${newLabel(item.name)?.description ?? ""}”`] };
      case "milestone": return { ...base, title: `The milestone “Week ${item.week}”`, does: ["Makes it in the repo"] };
      case "new": return { ...base, title: item.title, does: [...(item.week === null ? ["In the Backlog, without a milestone"] : [`Milestone: Week ${item.week}`, item.labels.includes(LIVE) ? FOR_LIVE : whom(item.who)]), `Labels: ${item.labels.join(", ")}`], text: item.body };
      case "take": return { ...base, title: item.title, url: `${repoUrl}/issues/${item.number}`, does: [`Label: ${item.label}`, ...(item.from ? [`Takes the label ${new Intl.ListFormat("en-US").format(item.from.labels)} off it`] : []), whom(item.who)], from: item.from?.name ?? null, waits: item.from?.waits ?? [] };
      case "link": return { ...base, title: item.title, does: [`Blocked by “${item.byTitle}”`] };
      case "change": {
        const { set, number } = item;
        return {
          ...base, title: item.title, url: `${repoUrl}/issues/${number}`,
          does: [set.close && "Closes it as not planned", set.title !== undefined && `New title: “${set.title}”`, set.size !== undefined && (set.size ? `Label: ${sizeLabel(set.size)}` : "No size label"), set.week !== undefined && (set.week === null ? "No milestone, so it's in the Backlog" : `Milestone: Week ${set.week}`), set.carried !== undefined && `Label: ${carriedLabel(set.carried)}`, set.live !== undefined && (set.live ? `Label: ${LIVE}. ${FOR_LIVE}` : `Takes the label ${LIVE} off it`), set.off !== undefined && `Takes ${new Intl.ListFormat("en-US").format(set.off)} off it`, set.who !== undefined && whom(set.who), set.add !== undefined && "Adds words at the end"].filter((one): one is string => typeof one === "string"),
          text: set.add === undefined ? null : addition(sprint, set.add), before: set.add === undefined ? null : (bodies.get(number) ?? null),
        };
      }
    }
  });
}
/** What stays of a list that's done: which card or issue each change was about and what became of it, without any words, titles or people. */
export const withoutWords = (items: readonly Item[]): Item[] =>
  items.map((item): Item => {
    const { is, number, url } = item.result;
    const result = { is, ...(number !== undefined && { number }), ...(url !== undefined && { url }) };
    switch (item.is) {
      // The mark finds an issue again when GitHub's answer got lost.
      case "new": return { is: "new", card: item.card, mark: item.mark, week: item.week, title: "", body: "", labels: [], who: null, result };
      case "change": return { is: "change", card: item.card, number: item.number, title: "", seen: { title: "", labels: [], milestone: null, assignees: [], body: "" }, set: {}, result };
      case "take": return { ...item, title: "", team: "", label: "", who: { member: "", name: "", accountId: null }, from: item.from && { ...item.from, name: "", labels: [], waits: [] }, result };
      case "link": return { ...item, title: "", byTitle: "", result };
      default: return { ...item, result };
    }
  });
