import type { Db } from "../auth/store";

/** What is wrong with the chosen cohort or organization, or null. */
export async function placementProblem(db: Pick<Db, "cohort" | "organization">, input: { cohortId: string | null; organizationId: string | null }): Promise<string | null> {
  const { cohortId, organizationId } = input;
  if (cohortId && !(await db.cohort.findUnique({ where: { id: cohortId }, select: { id: true } }))) return "Choose a cohort from the list.";
  if (organizationId && !(await db.organization.findUnique({ where: { id: organizationId }, select: { id: true } }))) {
    return "Choose an organization from the list.";
  }
  return null;
}
