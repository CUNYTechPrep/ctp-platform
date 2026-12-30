// A sprint of a team: what it plans, what it says looking back, and closing it. The TPM leads, and it's about the team and never about a person.
// Closing only stops changes to what's written here and to the sprint's standup notes. A sprint that nobody closed ends all the same. Pure, for the page and the routes.

import { z } from "zod";

import type { RepoWork } from "../team-badges/milestones";
import type { PlanFeature } from "./plan";

export const MAX_SPRINT_TEXT = 500;
export const SPRINT_CLOSED = "This sprint is closed. CTP staff can open it again.";
export const SPRINT_PARTS = {
  plan: [
    { id: "goal", name: "Goal", hint: "What works at the end that doesn't work now?" },
    { id: "away", name: "Who's away", hint: "Names and days. Leave out why." },
    { id: "waitsOn", name: "Waiting on another team", hint: "What you need, from which team, and by when." },
  ],
  retro: [
    { id: "wentWell", name: "What went well", hint: "Something you want to keep doing." },
    { id: "change", name: "What to change", hint: "About how you work, not about who." },
    { id: "tryNext", name: "One thing to try", hint: "It shows up in the next sprint's plan." },
  ],
} as const;
export type SprintPart = keyof typeof SPRINT_PARTS;
export type SprintText<P extends SprintPart = SprintPart> = Record<(typeof SPRINT_PARTS)[P][number]["id"], string>;
/** What's written down of one part, by whom. `by` is null for a writer whose account is gone. */
export type Written = { text: Record<string, string>; at: string; by: string | null };

const box = z.string().max(MAX_SPRINT_TEXT).transform((text) => text.trim());
const where = { teamId: z.string().min(1).max(64), sprint: z.number().int().min(1).max(20), /** The TPM isn't there, so someone else does it. */ standIn: z.boolean() };
/** `seen` is when the version on the page was saved. */
export const sprintTextSchema = z.discriminatedUnion("part", [
  z.object({ ...where, part: z.literal("plan"), seen: z.iso.datetime().nullable(), text: z.object({ goal: box, away: box, waitsOn: box }) }),
  z.object({ ...where, part: z.literal("retro"), seen: z.iso.datetime().nullable(), text: z.object({ wentWell: box, change: box, tryNext: box }) }),
]);
export type SprintTextChange = z.infer<typeof sprintTextSchema>;
export const closeSprintSchema = z.object(where);
export const reopenSprintSchema = z.object({ teamId: where.teamId, sprint: where.sprint });

/** `nobody` says that no one is assigned to it on GitHub yet. It never says who is. */
export type SprintFeature = PlanFeature & { week: number; nobody: boolean };
export type SprintWork = { url: string; features: SprintFeature[]; /** Open, from the weeks before. */ carried: (PlanFeature & { week: number })[]; noWeek: PlanFeature[]; /** GitHub has issues in these weeks that the platform can't see yet. */ unseen: boolean };

const show = ({ number, title, url, done }: PlanFeature): PlanFeature => ({ number, title, url, done });

/** What the repo says about the weeks of a sprint. */
export function sprintWork({ url, plans, features }: RepoWork, weeks: readonly number[]): SprintWork {
  const its = weeks.flatMap((week) => { const plan = plans.get(week); return plan ? [{ week, ...plan }] : []; });
  return {
    url,
    features: its.flatMap(({ week, features: planned }) => planned.map((one) => ({ ...show(one), week, nobody: one.assigneeIds.length === 0 }))),
    carried: features.flatMap((one) => (one.week !== null && one.week < weeks[0]! && !one.done ? [{ ...show(one), week: one.week }] : [])).sort((a, b) => a.week - b.week || a.number - b.number),
    noWeek: features.filter(({ week, done }) => week === null && !done).map(show),
    unseen: its.some(({ unseen }) => unseen),
  };
}

/** What to look at before a sprint is closed. None of it has to be done first. `unwritten` has the weeks where someone has no standup note. */
export function beforeClosing({ left, retro, unwritten, next }: { left: number; retro: boolean; unwritten: number[]; next: { sprint: number; goal: boolean; tpm: boolean } | null }): string[] {
  return [
    ...(left > 0 ? [`${left === 1 ? "1 feature isn't" : `${left} features aren't`} done. Move ${left === 1 ? "it" : "each"} to a later week on GitHub, or close it there.`] : []),
    ...(retro ? [] : ["The retro is empty, and you can't write it once the sprint is closed."]),
    ...unwritten.map((week) => `Someone has no standup note for Week ${week}, and nobody can write one once the sprint is closed.`),
    ...(next && !next.tpm ? [`Nobody is TPM of Sprint ${next.sprint} yet.`] : []),
    ...(next && !next.goal ? [`Sprint ${next.sprint} has no goal yet.`] : []),
  ];
}
