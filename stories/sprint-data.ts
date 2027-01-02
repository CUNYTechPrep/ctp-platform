// A sprint of one team, for the stories of its pages. The people and the projects are made up.

import type { RepoWork } from "../lib/team-badges/milestones";
import { clashesOf } from "../lib/team-plan/clashes";
import { askAtStandup, beforeClosing, sprintWork } from "../lib/team-plan/sprint";
import type { OwnSprint, SprintToRead } from "../lib/team-plan/sprints";

export const URL = "https://github.com/example-night-owls/study-map";
export const day = (number: number) => new Date(Date.UTC(2027, 1, 12 + number, 20));
/** Class every Friday, Week 5 on March 5. Sprint 2 is Weeks 5 and 6. */
export const classes = Array.from({ length: 13 }, (_, at) => ({ week: at + 1, startsAt: day((at - 1) * 7) }));
export const [BEFORE, NOW] = [day(16), day(24)];

export const feature = (number: number, title: string, week: number | null, closed: Date | null = null, opened: Date | null = day(-3)) => ({ number, title, url: `${URL}/issues/${number}`, done: closed !== null, week, size: number === 7 ? ("large" as const) : number === 4 ? ("small" as const) : null, opened, closed });
export const features = [feature(3, "Quiet hours filter", 4), feature(4, "Search by name", 5, day(17)), feature(5, "Sign-in errors", 5), feature(6, "Subway directions", 6, day(23)), feature(7, "Search by campus", 6), feature(9, "Rooms by floor", 6, null, day(19)), feature(8, "Photos of a room", null)];
export const repoOf = (of: RepoWork["features"]): RepoWork => {
  const pull = (number: number, title: string, more = {}) => ({ number, title, url: `${URL}/pull/${number}`, draft: false, reviewed: false, approved: false, closed: null as Date | null, merged: false, closing: [] as number[], authorId: null as string | null, ...more });
  const plans: RepoWork["plans"] = new Map([4, 5, 6].filter((week) => of.some((one) => one.week === week)).map((week) => [week, { url: `${URL}/milestone/${week}`, features: of.filter((one) => one.week === week).map((one) => ({ ...one, assigneeIds: one.number === 9 ? [] : ["7"] })), unseen: false }]));
  return { url: URL, repoId: "1", isPrivate: false, plans, features: of, others: [], issues: [], reviews: [], pulls: [pull(21, "Sign-in errors in plain words", { closing: [5] }), pull(22, "Colors", { draft: true })] };
};
export const repo = repoOf(features);
export const leftFrom = (week: number) => `Left from Sprint ${Math.floor((week - 1) / 2)}`;
/** Search by campus is due with what it waits for, and the Day Larks wait for the team. */
export const inTheWay: OwnSprint["waits"] = clashesOf(
  [
    { blocked: { id: "map#7", title: "Search by campus", url: `${URL}/issues/7`, team: "Night Owls", teamId: "owls", due: classes[5]!.startsAt }, by: { is: "feature", state: "open", id: "meter#2", title: "Send readings to the map", url: "https://github.com/example-day-larks/noise-meter/issues/2", team: "Day Larks", teamId: "larks", due: classes[5]!.startsAt } },
    { blocked: { id: "meter#3", title: "Readings by room", url: "https://github.com/example-day-larks/noise-meter/issues/3", team: "Day Larks", teamId: "larks", due: classes[5]!.startsAt }, by: { is: "feature", state: "open", id: "map#9", title: "Rooms by floor", url: `${URL}/issues/9`, team: "Night Owls", teamId: "owls", due: classes[5]!.startsAt } },
  ],
  { id: "owls", you: true },
  { from: classes[3]!.startsAt, until: classes[5]!.startsAt },
);
export const people = [["ana", "Ana Lima"], ["ben", "Ben Cole"], ["maya", "Maya Okafor"]].map(([member, name]) => ({ member: member!, name: name!, you: member === "ana", linked: true }));
export const held = (id: string, name: string, member: string | null) => ({ id, name, not: [], holder: member ? { member, name: people.find((one) => one.member === member)!.name } : null });
export const AT = "2027-03-01T21:00:00.000Z";
export const note = { did: "The map.", next: "Search.", inTheWay: "", at: AT, by: "Ana Lima" };
export const notes = [5].map((week) => ({ week, people: people.map(({ name }, at) => ({ name, standup: { note: at === 0 ? note : null, own: null } })) }));

export const STAR = "Students without a quiet home find a place to study within ten minutes.";
export const planning: OwnSprint = {
  id: "owls", name: "Night Owls", project: "A map of quiet places to study at night", northStar: { text: STAR, at: AT }, cohort: "C12, Spring", sprints: [1, 2], later: [3, 4, 5].map((sprint) => ({ sprint, written: false })), coming: null, sprint: 2, weeks: [5, 6], stage: "plan", starts: classes[4]!.startsAt, ends: classes[5]!.startsAt, over: false, canStart: true, needs: "Platform is empty, so the sprint can't start yet.", late: false,
  tpm: { name: "Ana Lima", you: true }, people,
  roles: [held("TPM", "TPM", "ana"), held("DEVOPS", "DevOps", "ben"), held("SECURITY", "Security", "ana"), held("PLATFORM", "Platform", null)],
  out: [],
  plan: { text: { goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "" }, at: AT, by: "Ana Lima" }, retro: null, hasRetro: true, tryNow: "Smaller pull requests, a review within a day.",
  work: sprintWork(repo, [5, 6], classes, BEFORE, { leftFrom }), taken: [], waits: { clashes: [], waits: [] }, nudge: null, partner: false, ask: null, notes: [], standup: null, closed: null, open: { plan: true, retro: false }, before: [], opens: { now: 2, plan: 2 },
};
export const progress: OwnSprint = {
  ...planning, stage: "progress", needs: null, work: sprintWork(repo, [5, 6], classes, NOW, { leftFrom }), ask: askAtStandup(repo, classes, NOW), notes,
  standup: { id: "owls", name: "Night Owls", cohort: "C12, Spring", weeks: [5], week: 5, sprint: 2, opens: { week: 6, at: "2027-03-12T19:00:00.000Z", wait: 2 * 86_400_000 }, locked: false, tpm: planning.tpm, people: people.map((person, at) => ({ ...person, note: at === 0 ? note : null, own: null })) },
};
/** The last class, where the team plans the next one too. */
export const ending: OwnSprint = { ...progress, opens: { now: 2, plan: 3 }, sprints: [1, 2, 3], later: planning.later.slice(1), open: { plan: false, retro: true }, over: true, ask: null, work: sprintWork(repo, [5, 6], classes, day(29), { leftFrom }), before: beforeClosing({ left: 3, unwritten: [5], retro: false, next: { sprint: 3, goal: false, tpm: false } }) };
/** The last class of the last sprint. Its retro is homework. */
export const last: OwnSprint = { ...ending, opens: { now: 5, plan: null }, sprint: 5, sprints: [1, 2, 3, 4, 5], later: [], weeks: [11, 12], starts: classes[10]!.startsAt, ends: classes[11]!.startsAt, hasRetro: false, before: beforeClosing({ left: 3, unwritten: [], retro: true, next: null }) };
export const finished: OwnSprint = { ...ending, opens: { now: 3, plan: 3 }, stage: "finished", standup: null, open: { plan: false, retro: false }, retro: { text: { wentWell: "Pairing on search.", change: "Reviews waited too long.", tryNext: "Ask for a review in standup." }, at: AT, by: "Ana Lima" }, closed: { at: day(28), by: "Ana Lima", features: { all: 5, done: 2, left: [5, 7, 9] } } };
export const toRead = ({ people: _people, standup: _standup, ...team }: OwnSprint, reopens = false): SprintToRead => ({ ...team, reopens, notesHere: true });
