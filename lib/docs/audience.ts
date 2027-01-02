// Which help pages are for whom. The menu and the search show people the pages
// about what they can use. It's a filter and not a lock: a link to any of them opens
// for everyone who's signed in. `program` is the one that's a lock too (mayOpen in menu.ts).
// All of them are in our public repo, so nothing private goes in a help page.
//
// Each page names one audience in its `for` line. The pages for people who build
// the platform are apart, in Docs (docs/help-pages.md).

import type { SectionRole } from "../../generated/prisma/enums";
import { inProgram, newestPlaces, type HomeworkViewer } from "../homework/access";
import type { Role } from "../roles";
import { isOnStaff } from "../permissions";

export const AUDIENCES = [
  /** Everyone who's signed in. */
  "members",
  /** Fellows, TAs, instructors and CTP staff. Nobody else can open these, also not with a link. */
  "program",
  /** Anyone in a section: fellows, TAs and instructors. */
  "homework",
  /** TAs and instructors. */
  "reviewers",
  "instructors",
  /** EPL partners. */
  "partners",
  /** CTP staff, who invite people. */
  "staff",
] as const;
export type Audience = (typeof AUDIENCES)[number];

export function audiencesOf(roles: readonly Role[], viewer: HomeworkViewer): ReadonlySet<Audience> {
  const mine = new Set<Audience>();
  if (roles.length === 0) return mine;
  mine.add("members");
  if (inProgram(roles, viewer)) mine.add("program");
  if (isOnStaff({ roles })) mine.add("staff");
  if (roles.includes("EPL_PARTNER")) mine.add("partners");
  // The newest cohort only, as on the homework pages.
  const places = new Set<SectionRole>(viewer.places.length > 0 ? newestPlaces(viewer).map((place) => place.role) : []);
  if (places.size > 0) mine.add("homework");
  if (places.has("TA") || places.has("INSTRUCTOR")) mine.add("reviewers");
  if (places.has("INSTRUCTOR")) mine.add("instructors");
  return mine;
}
