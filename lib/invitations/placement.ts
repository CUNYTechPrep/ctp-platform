import type { Db } from "../auth/store";
import type { Role } from "../roles";
import { isTeachingRole } from "../teaching";

/** What is wrong with the chosen cohort or organization, or null. */
export async function placementProblem(db: Pick<Db, "cohort" | "organization">, input: { role: Role; cohortId: string | null; organizationId: string | null }): Promise<string | null> {
  const { role, cohortId, organizationId } = input;
  // Which fellows a partner works with isn't for whoever invites them to say (lib/cohorts/partners.ts).
  if (cohortId && role === "EPL_PARTNER") return "An EPL partner's cohorts are picked on the Cohorts page, once they have an account.";
  if (cohortId && isTeachingRole(role)) return "The sections of an instructor or a TA say which cohort they're in.";
  if (cohortId && !(await db.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return "Choose a cohort from the list.";
  if (organizationId && !(await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    return "Choose an organization from the list.";
  }
  return null;
}
