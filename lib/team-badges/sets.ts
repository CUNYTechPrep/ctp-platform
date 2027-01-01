// The badges a team can earn, by track. A track without a set here has no team badges and no pages about them, and another
// track can have its own names, pictures and sprints without a change to the pages. Pure.

import { ROLE_BADGES, roleBadgeLabel } from "../badges/badges";
import { TRACKS, type TrackName } from "../permissions";

export type TeamBadgeKind = {
  /** Kept with each badge, so it never changes. */
  id: string;
  name: string;
  /** What the badges are called together. */
  plural: string;
  /** In public/badges, and the same for every week. The page says the week in words. */
  picture: string;
  /** What it's for, in one sentence. */
  about: string;
  /** What teams did when they have every badge of a sprint, after "6 of 9 teams". */
  together: string;
  /** Another picture for weeks right after each other. Without it there are no streaks. */
  streak?: string;
};
export type TeamBadgeSet = {
  kinds: readonly TeamBadgeKind[];
  /** The board starts fresh each sprint: `count` of them, each `weeks` long, from week `first`. The last one goes on to week `last`. A badge of another week is in none. Teams demo a sprint in the class after it, and the last one in its own last class. */
  sprints: { first: number; weeks: number; count: number; last: number };
  /** The roles that someone on the team has each sprint. The id is kept with each pick, so it never changes. */
  roles: readonly { id: string; name: string }[];
  /** The role that writes the notes of the standup in class. */
  standupBy: string;
};

export const HOMEWORK = "HOMEWORK";
export const MILESTONE = "MILESTONE";

export const TEAM_BADGES: Partial<Record<TrackName, TeamBadgeSet>> = {
  WEB_DEV: {
    kinds: [
      { id: MILESTONE, name: "Milestone", plural: "Milestones", picture: "/badges/milestone.webp", about: "The team finished everything it planned for the week.", together: "finished everything they planned" },
      { id: HOMEWORK, name: "Homework", plural: "Homework", picture: "/badges/homework.webp", about: "Everyone on the team is done with the week's homework.", together: "finished all their homework", streak: "/badges/streak.webp" },
    ],
    sprints: { first: 3, weeks: 2, count: 5, last: 12 },
    roles: ROLE_BADGES.map((id) => ({ id, name: roleBadgeLabel(id) })),
    standupBy: "TPM",
  },
};

export const TRACKS_WITH_BADGES = TRACKS.filter((track) => TEAM_BADGES[track]);
