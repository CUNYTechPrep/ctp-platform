// Which databases the seed may write into. It adds made-up people and sets their
// work back to how it began, so it must never run where real people's data is.
//
// Staging is the hard case. It starts out with made-up people only, and then
// staff and testers sign in there with their own accounts. That's what staging is
// for, and it doesn't make it production. The order tells the two apart: on
// staging the made-up people came first.

import { SAMPLE_PEOPLE } from "../auth/sample-people";
import { countRealEmails, isReservedEmail } from "./reserved-email";

export type PersonRow = { email: string; createdAt: Date };

export type SeedDecision = {
  ok: boolean;
  /** How many people in the database aren't made up. */
  real: number;
};

const SEEDED = new Set<string>(SAMPLE_PEOPLE.map(({ email }) => email));

/** True when the seed's own made-up people are in the database. Nobody can sign in as one of them on a deployed Worker. */
export const hasSeededPeople = (emails: readonly string[]) => emails.some((email) => SEEDED.has(email));

/**
 * May the seed write here?
 * - Only made-up people, or nobody yet: yes.
 * - Real people too: only on staging, and only when every one of them came after
 *   the made-up people did. A database that real people were in first is refused,
 *   whatever the settings say.
 */
export function decideSeed(people: readonly PersonRow[], { staging }: { staging: boolean }): SeedDecision {
  const real = countRealEmails(people.map(({ email }) => email));
  if (real === 0) return { ok: true, real };
  const seededAt = people.filter(({ email }) => SEEDED.has(email)).map(({ createdAt }) => createdAt.getTime());
  if (!staging || seededAt.length === 0) return { ok: false, real };
  const first = Math.min(...seededAt);
  return { ok: people.every(({ email, createdAt }) => isReservedEmail(email) || createdAt.getTime() > first), real };
}
