// Brainstorm (docs/brainstorm.md): who may open it, and one question to the AI. What anyone says is never saved. It comes with the question,
// goes to the AI, and only the number of tokens stays, for the team and without a name. Server only.

import type { AskRouter } from "../ai/classroom-router";
import type { Db, Tx } from "../auth/store";
import { isFlagEnabled } from "../experiments/flags";
import { takeTry } from "../homework/ai-tries";
import { BRAINSTORM_HELP_NOTE } from "../homework/help-note";
import { lockFellow } from "../homework/hints";
import { startOfDayInNewYork } from "../homework/weeks";
import { plansOnTeam } from "../team-badges/access";
import { classesOf } from "../team-badges/classes";
import { sharedWith } from "../teams/shared-projects";
import type { Role } from "../roles";
import { askBrainstorm } from "./ask";
import { issuesFor } from "./issues";
import { ASKS_A_DAY, type Asked, type Brainstorm, type Reply } from "./shapes";

const TEAM = { id: true, name: true, project: true, northStar: true, track: true, semesterId: true, sectionId: true, repoUrl: true, repoLabels: true, semester: { select: { startsOn: true } } } as const;
/** The teams someone is on whose staff turned it on. A partner's team never has it, also when it has a partner since then. */
export const brainstormsOnTeam = (userId: string, now: Date) => ({ ...plansOnTeam(userId, now), brainstorms: true, partners: { none: {} } });
const teamsFor = (db: Db, where: object) => db.team.findMany({ where, orderBy: { name: "asc" }, select: TEAM });
type Team = Awaited<ReturnType<typeof teamsFor>>[number];

const asksToday = (db: Db | Tx, teamId: string, now: Date) => db.brainstormAsk.count({ where: { teamId, createdAt: { gte: startOfDayInNewYork(now) } } });

/** What the page and the AI both go by. The teams that share the project are looked up each time, so it stops when the sharing does. */
async function around(db: Db, team: Team, now: Date) {
  const [classes, shared] = await Promise.all([classesOf(db, team, team.sectionId), sharedWith(db, [team.id])]);
  const ids = shared.get(team.id)?.others.map(({ id }) => id) ?? [];
  const others = ids.length === 0 ? [] : await db.team.findMany({ where: { id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true, repoUrl: true, repoLabels: true } });
  const { own, issues } = await issuesFor(db, team, others);
  return { others, issues, hasIssues: own, weeks: classes.filter(({ startsAt }) => startsAt > now).map(({ week, startsAt }) => ({ week, due: startsAt.toISOString() })) };
}

/** Whether someone can open it, for the buttons that lead there. */
export const canBrainstorm = async (db: Db, { userId, roles }: { userId: string; roles: readonly Role[] }, now: Date) => (await db.team.count({ where: brainstormsOnTeam(userId, now) })) > 0 && isFlagEnabled(db, "brainstorm", { personId: userId, roles });

/** The teams of someone that have it, and the page of the one they asked for, or of the first. */
export async function loadBrainstorm(db: Db, userId: string, asked: string | null, hasAi: boolean, now: Date): Promise<{ teams: { id: string; name: string }[]; page: Brainstorm | null }> {
  const teams = await teamsFor(db, brainstormsOnTeam(userId, now));
  const team = teams.find(({ id }) => id === asked) ?? teams[0];
  const names = teams.map(({ id, name }) => ({ id, name }));
  if (!team) return { teams: names, page: null };
  const [{ others, issues, hasIssues, weeks }, used] = await Promise.all([around(db, team, now), asksToday(db, team.id, now)]);
  return {
    teams: names,
    page: {
      id: team.id,
      name: team.name,
      northStar: team.northStar,
      repoUrl: team.repoUrl,
      hasIssues,
      issues: issues.map(({ week: _week, labels: _labels, blockedBy: _blockedBy, ...issue }) => issue),
      labels: team.repoLabels,
      weeks,
      left: hasAi ? Math.max(0, ASKS_A_DAY - used) : null,
      shares: others.map(({ name }) => name),
    },
  };
}

/** Null for someone whose team doesn't have it. */
export async function askWithTeam(db: Db, router: AskRouter | null, { userId, teamId, messages, drafts }: Asked & { userId: string }, now: Date): Promise<Reply | null> {
  const [team] = await teamsFor(db, { AND: [{ id: teamId }, brainstormsOnTeam(userId, now)] });
  if (!team) return null;
  if (!router) return { ai: "off", left: null };
  // Two at once can't take the last one. The account is locked before the team, as everywhere else, so two can't wait for each other.
  const askId = await db.$transaction(async (tx) => {
    await lockFellow(tx, userId);
    await tx.$executeRaw`SELECT 1 FROM "teams" WHERE "id" = ${teamId} FOR NO KEY UPDATE`;
    if ((await asksToday(tx, teamId, now)) >= ASKS_A_DAY) return null;
    if (!(await takeTry(tx, userId, now))) return null;
    return (await tx.brainstormAsk.create({ data: { teamId, createdAt: now }, select: { id: true } })).id;
  });
  if (askId === null) return { ai: "out", left: 0 };

  const giveBack = () => db.brainstormAsk.deleteMany({ where: { id: askId } });
  const { issues, weeks } = await around(db, team, now).catch(async (error: unknown) => {
    await giveBack();
    throw error;
  });
  const { answer, trouble, ...tokens } = await askBrainstorm(router, { project: team.project, northStar: team.northStar, messages, drafts, issues, weeks: weeks.map(({ week }) => week) });
  // Nothing came back, so the team keeps this one. It still counts as one of the person's tries.
  if (answer || tokens.tokensIn + tokens.tokensOut > 0) await db.brainstormAsk.update({ where: { id: askId }, data: tokens });
  else await giveBack();
  if (trouble) return { ai: "help", help: BRAINSTORM_HELP_NOTE };
  const left = Math.max(0, ASKS_A_DAY - (await asksToday(db, teamId, now)));
  return answer ? { ai: "answered", ...answer, left } : { ai: "no answer", left };
}
