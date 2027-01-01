// One team at a time takes an issue (docs/brainstorm.md). One that another team of the app has moves by its label: ours goes on, then theirs comes off, so
// in between it has both and nobody changes it. A move that stopped halfway is finished or taken back before the next list of either team. Server only.

import type { Db, Tx } from "../auth/store";
import { isFlagEnabled } from "../experiments/flags";
import { keepEvent } from "../github/store";
import { NotDone, SlowDown, Unclear, type OpenRepo } from "../github/write";
import { startOfDayInNewYork } from "../homework/weeks";
import { rolesOf } from "../roles";
import { sprintsNow } from "../team-badges/roles";
import { MOVING_MS } from "./service";
import { FROM_ONE_TEAM_A_DAY, othersOn, type Sharing } from "./shared";
import { appOf, askFirst, heldBy, lookToTake, sharingOf, type TakeItem } from "./shared-service";

const DAY_MS = 24 * 60 * 60 * 1000;
/** As long as a team's boards stay after a sprint. */
const KEEP_DAYS = 30;

/** Takes the only place for this issue. Null when another team is at it. One that no team had, and that stopped halfway, holds nobody up after a while. */
async function start(db: Db | Tx, take: { repoId: string; number: number; teamId: string; fromId?: string; endsAt?: Date }, now: Date): Promise<string | null> {
  await db.issueTake.deleteMany({ where: { OR: [{ repoId: take.repoId, number: take.number, fromId: null, startedAt: { lt: new Date(now.getTime() - MOVING_MS) } }, { settledAt: { not: null }, endsAt: { lt: new Date(now.getTime() - KEEP_DAYS * DAY_MS) } }] } });
  const [row] = await db.issueTake.createManyAndReturn({ data: [{ ...take, startedAt: now }], skipDuplicates: true, select: { id: true } });
  return row?.id ?? null;
}
export const lockTake = (db: Db, repoId: string, number: number, teamId: string, now: Date) => start(db, { repoId, number, teamId }, now);
export const unlockTake = async (db: Db, id: string) => void (await db.issueTake.deleteMany({ where: { id } }));

export type From = NonNullable<TakeItem["from"]>;
type Team = { id: string; repoUrl: string | null };
/** Looks at both teams once more while neither can change its plan, and takes the place. A string says why not. */
async function startMove(db: Db, team: Team, from: From, repoId: string, number: number, now: Date): Promise<{ id: string } | string> {
  return db.$transaction(async (tx) => {
    // Always in the same order, so two teams that take from each other don't wait for each other.
    for (const id of [team.id, from.id].sort()) await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${id} FOR NO KEY UPDATE`;
    const reads = tx as unknown as Db;
    const no = askFirst([from.name]);
    const sharing = await sharingOf(reads, team.repoUrl, now);
    if (sharing?.repoId !== repoId || !(await appOf(reads, sharing, team.id)).includes(from.id)) return no;
    const issue = await tx.gitHubIssue.findUnique({ where: { repoId_number: { repoId, number } }, select: { number: true, milestone: true, leftWeeks: true, openedAt: true } });
    if (!issue || (await heldBy(tx, repoId, [from.id], now))(issue, from.id)) return no;
    if ((await tx.issueTake.count({ where: { fromId: from.id, startedAt: { gte: startOfDayInNewYork(now) } } })) >= FROM_ONE_TEAM_A_DAY) return no;
    const theirs = await tx.team.findUniqueOrThrow({ where: { id: from.id }, select: { semesterId: true, track: true, sectionId: true } });
    const endsAt = (await sprintsNow(reads, theirs, now)).find(({ lastClass }) => lastClass !== null && lastClass > now)?.lastClass ?? now;
    const id = await start(tx, { repoId, number, teamId: team.id, fromId: from.id, endsAt }, now);
    return id ? { id } : "Another team is taking it right now. Look again in two minutes.";
  });
}
const settle = async (db: Db, id: string, took: boolean, now: Date) => void (took ? await db.issueTake.updateMany({ where: { id }, data: { settledAt: now } }) : await db.issueTake.deleteMany({ where: { id } }));

/** What a change came to when GitHub's answer got lost: it looks once. Null when even that says nothing. */
const labelsAfter = (repo: OpenRepo, number: number, wait: () => Promise<void>) => async (error: unknown): Promise<string[] | null> => {
  // Not there anymore is what we wanted.
  if (!(error instanceof Unclear) && !(error instanceof NotDone && error.status === 404)) throw error;
  await wait();
  return (await repo.issue(number).catch(() => null))?.labels ?? null;
};
const has = (labels: readonly string[], one: string) => labels.some((label) => label.toLowerCase() === one.toLowerCase());

export type Hands = {
  /** A second after the change before. */
  rest: () => Promise<void>;
  /** Saves that a change is on its way. */
  sending: () => Promise<void>;
  /** A moment before it looks again. */
  wait: () => Promise<void>;
  now: () => Date;
  /** Everything that has to hold for the one who pressed. */
  may: () => Promise<boolean>;
};
export type Moved = { is: "took" } | { is: "not" | "unsure"; note: string; /** GitHub asked for a break. */ slow?: number };

/** Moves an issue from another team of the app. Nobody is assigned here. */
export async function moveIssue(db: Db, repo: OpenRepo, team: Team, { number, card, label, from }: TakeItem & { from: From }, hands: Hands): Promise<Moved> {
  const repoId = card.slice(0, card.lastIndexOf("#"));
  let at = hands.now();
  const started = await startMove(db, team, from, repoId, number, at);
  if (typeof started === "string") return { is: "not", note: started };
  const { id } = started;
  const NOT: Moved = { is: "not", note: askFirst([from.name]) };
  const UNSURE: Moved = { is: "unsure", note: `GitHub didn't say whether it did this. Look at the labels there, and talk to ${from.name}.` };
  const ofBoth = async () => (await hands.may()) && (await stillBoth(db, team, from.id, repoId, hands.now()));
  /** Says that it's still at it. False when it was silent for so long that someone's list settles it. */
  async function stillHere(): Promise<boolean> {
    const next = new Date(Math.max(hands.now().getTime(), at.getTime() + 1));
    const { count } = await db.issueTake.updateMany({ where: { id, startedAt: at, settledAt: null }, data: { startedAt: next } });
    at = next;
    return count > 0;
  }
  /** Before anything was changed. */
  async function leave(note?: string): Promise<Moved> {
    await settle(db, id, false, hands.now());
    return note ? { is: "not", note } : NOT;
  }
  /** Their labels that came off by now. */
  const gone: string[] = [];
  /** What came off goes on again, and then our own label comes off, whoever may what by now. */
  async function takeBack(): Promise<Moved> {
    for (const theirs of gone) {
      await hands.rest();
      if (!(await stillHere())) return UNSURE;
      await hands.sending();
      const labels = await repo.addLabel(number, theirs).catch(labelsAfter(repo, number, hands.wait));
      if (!labels || !has(labels, theirs)) return UNSURE;
    }
    await hands.rest();
    if (!(await stillHere())) return UNSURE;
    await hands.sending();
    const labels = await repo.dropLabel(number, label).catch(labelsAfter(repo, number, hands.wait));
    return !labels || has(labels, label) ? UNSURE : leave();
  }
  let changed = false;
  try {
    const found = await lookToTake(db, repo, team, number, hands.now(), true);
    if (typeof found === "string") return await leave(found);
    const now = found.from;
    if (!now || now.id !== from.id) return await leave();
    const fine = [label.toLowerCase(), ...now.labels];
    await hands.sending();
    // When GitHub says no here, nothing was changed.
    const labels = await repo.addLabel(number, label).catch(labelsAfter(repo, number, hands.wait));
    changed = true;
    if (!labels || !has(labels, label)) return UNSURE;
    // The answer to a label only has labels.
    const issue = await repo.issue(number);
    if (othersOn([...labels, ...issue.labels], fine, found.sharing).length > 0 || issue.assignees.length > 0 || issue.milestone !== null || issue.state !== "open") return await takeBack();
    for (const theirs of issue.labels.filter((one) => now.labels.includes(one.toLowerCase()))) {
      await hands.rest();
      if (!(await ofBoth())) return await takeBack();
      if (!(await stillHere())) return UNSURE;
      await hands.sending();
      const left = await repo.dropLabel(number, theirs).catch(labelsAfter(repo, number, hands.wait));
      if (!left || has(left, theirs)) return UNSURE;
      gone.push(theirs);
    }
    await settle(db, id, true, hands.now());
    return { is: "took" };
  } catch (error) {
    if (!(error instanceof NotDone) && !(error instanceof Unclear) && !(error instanceof SlowDown)) throw error;
    const slow = error instanceof SlowDown ? { slow: error.ms } : {};
    // Once our label may be on, the row stays, and the next list of either team finishes it.
    return changed ? { ...UNSURE, ...slow } : { ...(await leave("GitHub didn't answer, or it said no. Nothing was changed.")), ...slow };
  }
}

/** Both teams have this public repo and the same app, and no partner has it. */
async function stillBoth(db: Db, team: Team, fromId: string, repoId: string, now: Date): Promise<Sharing | null> {
  const sharing = await sharingOf(db, team.repoUrl, now);
  return sharing?.repoId === repoId && (await appOf(db, sharing, team.id)).includes(fromId) ? sharing : null;
}

/** Whether someone on the team can still take one from another team here. Who pressed isn't kept with the issue. */
async function stillOn(db: Db, teamId: string): Promise<boolean> {
  const members = await db.teamMember.findMany({ where: { teamId, leftAt: null, user: { status: "ACTIVE" } }, select: { user: { select: { id: true, role: true, extraRoles: true } } } });
  for (const { user } of members) {
    const who = { personId: user.id, roles: rolesOf(user) };
    if ((await isFlagEnabled(db, "take_from_team", who)) && (await isFlagEnabled(db, "pick_work", who))) return true;
  }
  return false;
}

/** Whether something of these teams stopped halfway. */
const halfway = (teamId: string, now: Date) => ({ settledAt: null, fromId: { not: null }, startedAt: { lt: new Date(now.getTime() - MOVING_MS) }, OR: [{ teamId }, { fromId: teamId }] });
export const isHalfway = async (db: Db, teamId: string, repoId: string, now: Date) => (await db.issueTake.count({ where: { ...halfway(teamId, now), repoId } })) > 0;

/** Settles what stopped halfway, by what GitHub has now: with both labels on, it's finished when everything still holds, and otherwise our label comes off. */
export async function settleTakes(db: Db, repo: OpenRepo, teamId: string, repoId: string, now: Date): Promise<void> {
  const rows = await db.issueTake.findMany({ where: { ...halfway(teamId, now), repoId }, select: { id: true, number: true, startedAt: true, fromId: true, team: { select: { id: true, repoUrl: true, repoLabels: true } }, from: { select: { repoLabels: true } } } });
  for (const { id, number, startedAt, fromId, team, from } of rows) {
    // Two lists at once: only one of them goes on, and it has a while for it.
    const { count } = await db.issueTake.updateMany({ where: { id, startedAt, settledAt: null }, data: { startedAt: now } });
    if (count === 0) continue;
    const looked = await repo.look(number).catch((error: unknown) => { if (error instanceof NotDone && [404, 410].includes(error.status ?? 0)) return null; throw error; });
    if (!looked) {
      // It's gone from the repo.
      await settle(db, id, false, now);
      continue;
    }
    const { issue } = looked;
    const [ours, theirs] = [team, from!].map(({ repoLabels }) => issue.labels.filter((label) => repoLabels.some((one) => one.toLowerCase() === label.toLowerCase())));
    if (ours!.length === 0 || theirs!.length === 0) {
      await settle(db, id, ours!.length > 0, now);
    } else {
      const sharing = await stillBoth(db, team, fromId!, repoId, now);
      const kept = await db.gitHubIssue.findUnique({ where: { repoId_number: { repoId, number } }, select: { leftWeeks: true, openedAt: true } });
      const isHeld = await heldBy(db, repoId, [fromId!], now);
      const holds = (await stillOn(db, team.id)) && sharing !== null && kept !== null && issue.state === "open" && issue.assignees.length === 0 && !isHeld({ number, milestone: issue.milestone, ...kept }, fromId!) && othersOn(issue.labels, [...ours!, ...theirs!].map((label) => label.toLowerCase()), sharing).length === 0;
      for (const label of holds ? theirs! : ours!) await repo.dropLabel(number, label);
      await settle(db, id, holds, now);
    }
    const { event } = await repo.look(number);
    if (event) await keepEvent(db, event);
  }
}
