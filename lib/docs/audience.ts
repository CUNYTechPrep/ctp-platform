// Which help pages are for whom. The menu and the search show people the pages
// about what they can use. It's a filter and not a lock: these pages are in our
// public repo, and a link to any of them opens for everyone who's signed in. So
// nothing private goes in a help page.
//
// Each page names one audience in its `for` line.

import type { SectionRole } from "../../generated/prisma/enums";
import { newestPlaces, type HomeworkViewer } from "../homework/access";
import type { Role } from "../roles";

export const AUDIENCES = [
  /** Everyone with an account, except guests. */
  "members",
  /** Anyone in a section: fellows, TAs and instructors. */
  "homework",
  /** TAs and instructors. */
  "reviewers",
  "instructors",
  /** CTP staff, who invite people. */
  "staff",
] as const;
export type Audience = (typeof AUDIENCES)[number];

export function audiencesOf(role: Role, viewer: HomeworkViewer): ReadonlySet<Audience> {
  const mine = new Set<Audience>();
  if (role === "GUEST") return mine;
  mine.add("members");
  if (role === "STAFF") mine.add("staff");
  // The newest cohort only, as on the homework pages.
  const roles = new Set<SectionRole>(viewer.places.length > 0 ? newestPlaces(viewer).map((place) => place.role) : []);
  if (roles.size > 0) mine.add("homework");
  if (roles.has("TA") || roles.has("INSTRUCTOR")) mine.add("reviewers");
  if (roles.has("INSTRUCTOR")) mine.add("instructors");
  return mine;
}
