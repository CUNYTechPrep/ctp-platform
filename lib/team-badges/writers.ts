// Who opened an issue, in a public repo where anyone can. An issue template can put a label on for whoever opens one, so a label alone doesn't make it the
// team's. Server only.

import type { Db } from "../auth/store";
import { PLATFORM } from "../github/platform";
import { teamsWith } from "../github/store";
import { hasRole } from "../roles";

/** Which of these GitHub accounts someone has who is or was on a team of this repo, or who's on CTP staff. What the platform added is from one of them too. */
export async function knownWriters(db: Db, repo: string, authors: readonly (string | null)[]): Promise<Set<string>> {
  const accounts = [...new Set(authors.flatMap((one) => one ?? []))].filter((one) => one !== PLATFORM);
  if (accounts.length === 0) return new Set([PLATFORM]);
  const ids = (await teamsWith(db, [repo])).map(({ id }) => id);
  const found = await db.account.findMany({ where: { providerId: "github", accountId: { in: accounts }, user: { status: "ACTIVE", OR: [hasRole("STAFF"), { teams: { some: { teamId: { in: ids } } } }] } }, select: { accountId: true } });
  return new Set([PLATFORM, ...found.map(({ accountId }) => accountId)]);
}

type Issue = { number: number; authorId: string | null; week: number | null };
/** The numbers of the issues that someone else opened and nobody planned. In a repo that teams share, the team's label is put on by hand, so there it's the team's. One from before we kept who opened it stays the team's too. */
export async function fromOutside(db: Db, repo: string, repoLabels: readonly string[], issues: readonly Issue[]): Promise<Set<number>> {
  if (repoLabels.length > 0) return new Set();
  const loose = issues.filter(({ authorId, week }) => authorId !== null && week === null);
  const known = await knownWriters(db, repo, loose.map(({ authorId }) => authorId));
  return new Set(loose.flatMap(({ number, authorId }) => (known.has(authorId!) ? [] : [number])));
}
