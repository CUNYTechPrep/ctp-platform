// Whose repo one is. Without the database client, because the pages that go by a team's work are in Storybook too.

import type { Db, Tx } from "../auth/store";
import { ADDRESS, repoOf } from "./repo-name";

/** The teams that have one of these repos, of any semester, and whether an EPL partner follows them. */
export async function teamsWith(db: Db | Tx, names: readonly string[]) {
  if (names.length === 0) return [];
  const addresses = names.flatMap((name) => [`${ADDRESS}${name}`, `${ADDRESS}${name}.git`]);
  const teams = await db.team.findMany({ where: { OR: addresses.map((repoUrl) => ({ repoUrl: { equals: repoUrl, mode: "insensitive" as const } })) }, select: { id: true, repoUrl: true, partners: { take: 1, select: { userId: true } } } });
  // An underscore can stand for any letter in a search like that, so it's compared once more.
  return teams.map(({ id, repoUrl, partners }) => ({ id, repo: repoOf(repoUrl!), partner: partners.length > 0 })).filter(({ repo }) => names.includes(repo));
}
