// How a team's plan stands: what's late, what's due, what a pull request waits on, and what to ask at standup. The plan page and the TPM
// brief in Slack both go by it. Pure and without imports, because plain Node reads it too (scripts/tpm-brief). It's about a team's plan, never about a person.

export type Planned = { number: number; /** The class it's due by. Null without one. */ week: number | null; open: boolean };
export type Sorted<T> = { total: number; done: T[]; late: T[]; dueNow: T[]; dueNext: T[]; /** Due after that. */ later: T[]; noWeek: T[]; left: number };

/** `week` is the week of the next class. */
export function sortPlan<T extends Planned>(features: readonly T[], week: number): Sorted<T> {
  const all = [...features].sort((a, b) => (a.week ?? 99) - (b.week ?? 99) || a.number - b.number);
  const open = all.filter((feature) => feature.open);
  const due = (is: (due: number) => boolean) => open.filter((feature) => feature.week !== null && is(feature.week));
  return { total: all.length, done: all.filter((feature) => !feature.open), late: due((at) => at < week), dueNow: due((at) => at === week), dueNext: due((at) => at === week + 1), later: due((at) => at > week + 1), noWeek: open.filter((feature) => feature.week === null), left: open.length };
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export type OpenPull = {
  number: number;
  draft: boolean;
  reviewed: boolean;
  approved: boolean;
  /** The rest is only in the brief, which asks GitHub. The platform doesn't store it. */
  fromCodeRabbit?: number;
  serious?: number;
  fromPeople?: number;
  newComments?: number;
  threadsCut?: boolean;
  changesRequested?: boolean;
  revised?: boolean;
  failing?: boolean;
};

/** What a pull request is waiting on, a few words each. Empty when nothing says so. */
export function waitingOn(pull: OpenPull): string[] {
  const { fromCodeRabbit = 0, serious = 0, fromPeople = 0, newComments = 0 } = pull;
  const parts: string[] = [];
  if (pull.draft) parts.push("draft");
  if (fromCodeRabbit > 0) parts.push(`${plural(fromCodeRabbit, "open CodeRabbit comment")}${serious > 0 ? ` (${serious} major or critical)` : ""}`);
  if (fromPeople > 0) parts.push(`${plural(fromPeople, "open review comment")} from people`);
  if (newComments > 0) parts.push(`${plural(newComments, "new comment")} in the conversation`);
  if (pull.threadsCut) parts.push("more review threads than this can count");
  if (pull.changesRequested) parts.push("changes requested");
  if (!pull.reviewed && !pull.draft) parts.push("no review yet");
  if (pull.revised) parts.push("new commits since its last review");
  if (pull.failing) parts.push("checks failing");
  if (pull.approved) parts.push("approved");
  return parts;
}

const numbers = (features: readonly { number: number }[]) => features.slice(0, 2).map(({ number }) => `#${number}`).join(" and ");

/** One sentence about the plan, and one question for standup about whatever matters most. `weekday` is the day of the next class. */
export function standupWords(plan: Pick<Sorted<{ number: number }>, "total" | "left" | "late" | "noWeek" | "dueNow" | "dueNext"> & { pullRequests: readonly OpenPull[] }, { isToday, weekday }: { isToday: boolean; weekday: string }): { summary: string; question: string } {
  const { total, left, late, noWeek, dueNow, dueNext, pullRequests } = plan;
  if (total === 0) return { summary: "There are no planned features on the board yet.", question: "What are you building, and which week is each piece due?" };
  if (left === 0) return { summary: "Every planned feature is closed.", question: "Does it all work in the running app, and what's worth adding before demo night?" };
  if (late.length > 0) return { summary: `${plural(late.length, "planned feature is", "planned features are")} late.`, question: `What does #${late[0]!.number} need to work by ${isToday ? "today's class" : weekday}, and should something else move to make room?` };
  if (noWeek.length > 0) return { summary: `Nothing is late, but ${plural(noWeek.length, "feature has", "features have")} no due week.`, question: `Which week is ${numbers(noWeek)} due?` };
  const commented = pullRequests.find((pull) => !pull.draft && (pull.fromCodeRabbit ?? 0) + (pull.fromPeople ?? 0) > 0);
  if (commented) return { summary: `Nothing is late, and #${commented.number} has review comments to work through.`, question: `What's left to answer or fix on #${commented.number}?` };
  if (dueNow.length > 0) return { summary: `Nothing is late, and ${plural(dueNow.length, "feature is", "features are")} due this week.`, question: `Can you show ${numbers(dueNow)} working in the app ${isToday ? "in class today" : `on ${weekday}`}?` };
  const upcoming = dueNext[0];
  return { summary: "Nothing is late, and nothing is due this week.", question: upcoming ? `What's the first thing that could slow down #${upcoming.number}?` : "What can you start early, while there's room?" };
}
