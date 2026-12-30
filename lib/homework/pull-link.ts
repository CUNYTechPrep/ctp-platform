// What a fellow turns in for a part of an Interview Prep Task: the link to a pull request
// on GitHub, and nothing after its number. No server code, so the page can use it.

import type { Db } from "../auth/store";

const PULL = /^https:\/\/github\.com\/([a-z\d](?:-?[a-z\d]){0,38})\/([\w.-]{1,100})\/pull\/([1-9]\d{0,9})$/i;

const NOT_ONE = "That isn't the link to a pull request yet. It looks like https://github.com/you/your-repo/pull/1, with nothing after the number.";

/** What is wrong with the link, or null. */
export const unfinishedPull = (text: string): string | null => (PULL.test(text.trim()) ? null : NOT_ONE);

/** Whether both go to the same pull request. GitHub doesn't mind capitals in a name. */
export const samePull = (one: string, other: string): boolean => PULL.test(one.trim()) && one.trim().toLowerCase() === other.trim().toLowerCase();

/** What is wrong with the link for a part of an Interview Prep Task, or null. Each part is a pull request of its own. */
export async function pullProblem(db: Pick<Db, "submission">, { userId, itemId, link }: { userId: string; itemId: string; link: string }): Promise<string | null> {
  const problem = unfinishedPull(link);
  if (problem) return problem;
  const others = await db.submission.findMany({ where: { userId, itemId: { not: itemId }, status: "SUBMITTED", item: { kind: "REPO" } }, select: { body: true } });
  return others.some(({ body }) => samePull(link, body)) ? "You turned in this pull request for another part. Each part gets its own." : null;
}
