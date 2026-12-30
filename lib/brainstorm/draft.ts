// What's worth a look on the draft of an issue, and GitHub's own form with the draft in it. Advice only: nothing here stops anyone. Pure.

import { mostAlike, wordsOf } from "./alike";
import type { DraftIssue, Issue, Week } from "./shapes";

export type Advice = { ok: boolean; text: string; /** An issue that looks the same. */ issue?: Issue };
type Draft = Pick<DraftIssue, "title" | "done" | "week">;

/** One line for each thing it says has to be true. */
const parts = (done: string) => done.split(/\n|(?<=[.;])\s+/).filter((part) => wordsOf(part).size > 0);
const MOST_PARTS = 5;

export function adviceOn({ title, done, week }: Draft, { weeks, issues }: { weeks: readonly Week[]; issues: readonly Issue[] }): Advice[] {
  const same = mostAlike(title, issues);
  const many = parts(done).length > MOST_PARTS;
  return [
    wordsOf(done).size >= 3 ? { ok: true, text: "It says when it's done." } : { ok: false, text: "Say what's true when it's done, so anyone can check it." },
    week === null ? { ok: false, text: "Pick the week it's for." } : weeks.some((one) => one.week === week) ? { ok: true, text: `It's for Week ${week}.` } : { ok: false, text: `Week ${week}'s class is over. Pick a later one.` },
    many ? { ok: false, text: `It has more than ${MOST_PARTS} things to do. Can you split it?` } : / and /i.test(title) ? { ok: false, text: "Its title has \"and\" in it. Are these two features?" } : { ok: true, text: "It looks like one feature." },
    same ? { ok: false, text: same.open ? "There's an issue like it already:" : "There was an issue like it, and it's closed:", issue: same } : { ok: true, text: issues.length > 0 ? "No issue like it that we can see." : "We can't see your issues, so check that it isn't there yet." },
  ];
}

const nameOf = ({ url, number }: Pick<Issue, "url" | "number">) => `${url.replace(/^https:\/\/github\.com\//, "").replace(/\/issues\/\d+$/, "")}#${number}`;

/** The text of the issue. */
export function issueBody({ done, blockedBy }: Pick<DraftIssue, "done" | "blockedBy">): string {
  return [done && `## Done when\n\n${done}`, blockedBy.length > 0 && `Blocked by ${blockedBy.map(nameOf).join(", ")}`].filter(Boolean).join("\n\n");
}
export const issueText = (draft: DraftIssue): string => [`# ${draft.title}`, issueBody(draft), [draft.week !== null && `Milestone: Week ${draft.week}`, draft.labels.length > 0 && `Labels: ${draft.labels.join(", ")}`].filter(Boolean).join("\n")].filter(Boolean).join("\n\n");

/** GitHub's form for a new issue, filled in. Nothing is sent until someone presses the button there. */
export function formUrl(repoUrl: string, draft: DraftIssue): string {
  const fields = new URLSearchParams({ title: draft.title, body: issueBody(draft), ...(draft.labels.length > 0 && { labels: draft.labels.join(",") }), ...(draft.week !== null && { milestone: `Week ${draft.week}` }) });
  return `${repoUrl.replace(/\/+$/, "")}/issues/new?${fields}`;
}
