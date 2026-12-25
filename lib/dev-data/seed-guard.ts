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

/**
 * True when anybody in the database is made up. It looks for the kind of address
 * and not for the seed's own people, so it still finds the rest after somebody
 * deleted a few of them. Real people can't have such an address.
 */
export const hasMadeUpPeople = (emails: readonly string[]) => emails.some(isReservedEmail);

/**
 * May the seed write here?
 * - Only made-up people, or nobody yet: yes.
 * - Real people too: only on staging, and only when every one of them came after
 *   the first of the seed's people did. A database that real people were in first is refused
 *   there too.
 */
export function decideSeed(people: readonly PersonRow[], { staging }: { staging: boolean }): SeedDecision {
  const real = countRealEmails(people.map(({ email }) => email));
  if (real === 0) return { ok: true, real };
  const seededAt = people.filter(({ email }) => SEEDED.has(email)).map(({ createdAt }) => createdAt.getTime());
  if (!staging || seededAt.length === 0) return { ok: false, real };
  const first = Math.min(...seededAt);
  return { ok: people.every(({ email, createdAt }) => isReservedEmail(email) || createdAt.getTime() > first), real };
}
