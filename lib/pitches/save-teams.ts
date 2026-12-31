// Saves a draft of teams with one press, and the sizes it goes by. For whoever may change the teams of the track. The
// draft itself is worked out in the browser (draft.ts), so everything it says is looked at again here.

import { z } from "zod";

import { lockManager, managesTeams } from "../admin/managers";
import { NOT_STAFF_NOW } from "../admin/roles";
import { OTHER_TRACK } from "../admin/scope";
import { writeAudit, writeAudits } from "../admin/write-audit";
import type { Db, Tx } from "../auth/store";
import { notDroppedFrom } from "../cohorts/dropped";
import { isPartner } from "../cohorts/partners";
import { lockCohort, type CohortResult } from "../cohorts/service";
import { unassignedName } from "../teams/teams";
import { lockSection, pitchesHere, pitchItemOf } from "./on-the-list";
import { isTheirProject, pickSchema, PREP, toColumns, type Picked } from "./rules";
import { MOST_PEOPLE, sizesSchema, usualSizes } from "./sizes";

const id = z.string().min(1).max(64);

export const saveTeamsSchema = z.strictObject({
  sectionId: id,
  /** When the page had what the draft goes by. */
  asOf: z.iso.datetime(),
  groups: z
    .array(z.strictObject({ key: pickSchema, /** A team there is, or null for a new one. */ teamId: id.nullable(), people: z.array(id).min(1).max(MOST_PEOPLE) }))
    .min(1, "There's nobody to put on a team.")
    .max(60)
    .refine((groups) => {
      const people = groups.flatMap((group) => group.people);
      return new Set(people).size === people.length && new Set(groups.map(({ key }) => key)).size === groups.length;
    }, "Everyone can be on one team only."),
});
export type SaveTeams = z.output<typeof saveTeamsSchema>;

export const saveSizesSchema = z.strictObject({ sectionId: id, sizes: z.array(z.strictObject({ key: pickSchema, sizes: sizesSchema })).min(1).max(120) });
export type SaveSizes = z.output<typeof saveSizesSchema>;

const no = (status: 403 | 404 | 409, message: string) => ({ ok: false, status, message }) as const;
const NO_SECTION = no(404, "There's no such section.");
const OFF_THE_LIST = no(409, "A choice in this draft isn't on the list anymore. The page shows the latest now, so draft again.");
const OLDER = no(409, "Someone in this draft changed their pitch or their ranking meanwhile. The page shows the latest now, so draft again.");
const WENT_OFF_OR_BACK = no(409, "An instructor took a pitch that someone in this draft wrote or ranked off the list or put it back meanwhile. The page shows the latest now, so draft again.");
const CHANGED_PITCH = no(409, "A pitch in this draft was changed meanwhile. The page shows the latest now, so draft again.");
const CHANGED_CHOICE = no(409, "A choice in this draft was changed meanwhile. The page shows the latest now, so draft again.");
const LONGEST_NAME = 60;

type Section = { id: string; name: string; cohortId: string; semesterId: string; track: "WEB_DEV" | "DATA_SCIENCE"; semester: { term: "FALL" | "SPRING" } };
/** The section, when this person may change its teams, or why not. */
async function mine(tx: Tx, actorId: string, sectionId: string, people: string[], now: Date): Promise<{ section: Section } | { refused: Extract<CohortResult, { ok: false }> }> {
  const manager = await lockManager(tx, actorId, people, now);
  if (!manager) return { refused: no(403, NOT_STAFF_NOW) };
  const section = await tx.section.findUnique({ where: { id: sectionId }, select: { id: true, name: true, cohortId: true, semesterId: true, track: true, semester: { select: { term: true } } } });
  if (!section) return { refused: NO_SECTION };
  return managesTeams(manager, section) ? { section } : { refused: no(403, OTHER_TRACK) };
}

/** What's on this section's list now: the pitches of its fellows and its lines, with what a team and its size go by. */
async function onTheListNow(tx: Tx, section: Section, now: Date) {
  const item = await pitchItemOf(tx, { sectionId: section.id, cohortId: section.cohortId, semesterId: section.semesterId, track: section.track }, now);
  const pitches = item ? await tx.projectPitch.findMany({ where: { itemId: item.id, live: true, offAt: null, user: pitchesHere({ sectionId: section.id, cohortId: section.cohortId }) }, select: { id: true, title: true, solo: true, credit: true, updatedAt: true } }) : [];
  const lines = await tx.projectChoice.findMany({ where: { sectionId: section.id, hiddenAt: null }, select: { id: true, title: true, updatedAt: true, partners: { where: { place: { user: isPartner() } }, select: { userId: true } } } });
  return { pitches, lines };
}

/** All of it or nothing. Whoever is on a team already stays there, so a draft with one of them is an old one. So is one from before someone changed what they want. */
export async function saveTeams(db: Db, { actorId, sectionId, asOf, groups, now = new Date() }: SaveTeams & { actorId: string; now?: Date }): Promise<CohortResult> {
  const people = groups.flatMap((group) => group.people);
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const found = await mine(tx, actorId, sectionId, people, now);
    if ("refused" in found) return found.refused;
    const { section } = found;
    const { cohortId, semesterId, track } = section;
    // So two teams don't get one name.
    await lockCohort(tx, cohortId);
    const here = await tx.user.count({
      where: { id: { in: people }, ...pitchesHere({ sectionId, cohortId }), cohortMemberships: { some: { cohortId, droppedAt: null, role: { in: ["FELLOW", "ALUMNI"] }, tracks: { some: { semesterId, track } } } }, AND: notDroppedFrom(cohortId) },
    });
    if (here !== people.length) return no(409, "Someone in this draft isn't in the section anymore. The page shows the latest now, so draft again.");
    const placed = await tx.teamMember.count({ where: { userId: { in: people }, leftAt: null, team: { semesterId, track } } });
    if (placed > 0) return no(409, "Someone in this draft was put on a team meanwhile. The page shows the latest now, so draft again.");

    // Their accounts are locked, so none of them can change it from here on.
    const newer = { userId: { in: people }, updatedAt: { gt: new Date(asOf) }, item: { semesterId, track } };
    if ((await tx.projectPitch.count({ where: newer })) + (await tx.projectVote.count({ where: newer })) > 0) return OLDER;
    // An instructor's change doesn't wait for their account. A pitch for class credit that came back is its writer's project again, and one
    // that they ranked can be better than what an older draft has for them. Staff who saw that it's back can still put them there.
    const theirs = await tx.projectPitch.findMany({ where: { live: true, item: { semesterId, track }, user: pitchesHere({ sectionId, cohortId }), OR: [{ userId: { in: people } }, { ranks: { some: { userId: { in: people } } } }] }, select: { id: true } });
    const pitchIds = theirs.map(({ id }) => id);
    const used = groups.flatMap(({ key }) => toColumns(key).pitchId ?? []);
    // All of them at once and in this order, as whoever saves sizes locks them, so the two can't wait for each other.
    const locked = [...new Set([...pitchIds, ...used])];
    if (locked.length > 0) await tx.$queryRaw`SELECT "id" FROM "project_pitches" WHERE "id" = ANY(${locked}) ORDER BY "id" FOR SHARE`;
    if ((await tx.projectPitch.count({ where: { id: { in: pitchIds }, live: true, offChangedAt: { gt: new Date(asOf) } } })) > 0) return WENT_OFF_OR_BACK;
    // Someone who isn't in the draft can change or withdraw a pitch that others are drafted for. That waits, or goes first. It can be
    // theirs for class credit by now.
    if ((await tx.projectPitch.count({ where: { id: { in: used }, live: true, updatedAt: { gt: new Date(asOf) } } })) > 0) return CHANGED_PITCH;
    // The same for a line, because a new team is named after it. The section itself stays free: someone's own save holds it and waits for
    // their account, which is locked here.
    const choices = groups.flatMap(({ key }) => toColumns(key).choiceId ?? []);
    if (choices.length > 0) await tx.$queryRaw`SELECT "id" FROM "project_choices" WHERE "id" = ANY(${choices}) ORDER BY "id" FOR SHARE`;
    if ((await tx.projectChoice.count({ where: { id: { in: choices }, hiddenAt: null, updatedAt: { gt: new Date(asOf) } } })) > 0) return CHANGED_CHOICE;
    const { pitches, lines } = await onTheListNow(tx, section, now);
    const titleOf = (key: Picked) => {
      const { pitchId, choiceId } = toColumns(key);
      return (pitchId ? pitches.find((pitch) => pitch.id === pitchId) : lines.find((line) => line.id === choiceId))?.title ?? null;
    };
    const teams = await tx.team.findMany({ where: { semesterId }, select: { id: true, name: true, track: true, noProject: true } });
    const names = teams.map(({ name }) => name);
    const about = { cohortId, term: section.semester.term, track };
    const audits: Parameters<typeof writeAudits>[1][number][] = [];
    for (const { key, teamId, people: ids } of groups) {
      const noProject = key === PREP.key;
      const title = noProject ? null : titleOf(key);
      if (!noProject && title === null) throw new Refused(OFF_THE_LIST);
      let team = teamId === null ? null : teams.find((one) => one.id === teamId);
      if (team === undefined || (team && (team.track !== track || team.noProject !== noProject))) throw new Refused(no(409, "A team in this draft changed meanwhile. The page shows the latest now, so draft again."));
      if (!team) {
        const name = title === null ? unassignedName(names) : freeName(title, names);
        names.push(name);
        const { pitchId, choiceId } = toColumns(key);
        // A partner has its own ways, so a team for one of theirs doesn't start with a sprint to plan here. Staff link the partner on the team's form.
        const plansHere = !lines.some((line) => line.id === choiceId && line.partners.length > 0);
        // Without a project of its own yet, because a team with one has a public page. It only remembers what it was drafted for.
        const created = await tx.team.create({ data: { cohortId, semesterId, track, name, sectionId, noProject, plansHere, pitchId, choiceId }, select: { id: true } });
        team = { id: created.id, name, track, noProject };
        audits.push({ actorId, action: "team.created", targetType: "team", targetId: team.id, metadata: { ...about, team: name, to: { name, section: section.name, ...(noProject && { noProject: "no project" }), project: "", projectUrl: null, repoUrl: null, repoLabels: null, ...(!noProject && { plans: plansHere ? "plans on the platform" : "doesn't plan on the platform" }), brainstorm: null } } });
      }
      const { id: onto, name } = team;
      await tx.teamMember.createMany({ data: ids.map((userId) => ({ teamId: onto, userId, joinedAt: now })) });
      for (const userId of ids) audits.push({ actorId, action: "team.member_added", targetType: "user", targetId: userId, metadata: { ...about, teamId: onto, team: name } });
    }
    await writeAudits(tx, audits);
    return { ok: true };
  }).catch((error: unknown) => {
    if (error instanceof Refused) return error.answer;
    throw error;
  });
}

/** So nothing of it is saved. */
class Refused extends Error {
  constructor(readonly answer: Extract<CohortResult, { ok: false }>) {
    super("The draft wasn't saved.");
  }
}

/** The title, or with a number after it when another team is called that. */
export function freeName(title: string, taken: readonly string[]): string {
  const names = new Set(taken.map((name) => name.trim().toLowerCase()));
  for (let number = 1; ; number++) {
    const after = number === 1 ? "" : ` ${number}`;
    const name = `${title.slice(0, LONGEST_NAME - after.length).trim()}${after}`;
    if (!names.has(name.toLowerCase())) return name;
  }
}

/** The usual size is saved as none, so it still changes with the pitch. */
export async function saveSizes(db: Db, { actorId, sectionId, sizes, now = new Date() }: SaveSizes & { actorId: string; now?: Date }): Promise<CohortResult> {
  return db.$transaction(async (tx): Promise<CohortResult> => {
    const found = await mine(tx, actorId, sectionId, [], now);
    if ("refused" in found) return found.refused;
    // A pitch or a line that changes right now waits, or goes first. Then this one goes by what it is after that.
    await lockSection(tx, sectionId);
    // In the order that a draft locks them, so the two can't wait for each other.
    const [pitchIds, choiceIds] = [sizes.flatMap(({ key }) => toColumns(key).pitchId ?? []), sizes.flatMap(({ key }) => toColumns(key).choiceId ?? [])];
    if (pitchIds.length > 0) await tx.$queryRaw`SELECT "id" FROM "project_pitches" WHERE "id" = ANY(${pitchIds}) ORDER BY "id" FOR NO KEY UPDATE`;
    if (choiceIds.length > 0) await tx.$queryRaw`SELECT "id" FROM "project_choices" WHERE "id" = ANY(${choiceIds}) ORDER BY "id" FOR NO KEY UPDATE`;
    const { pitches, lines } = await onTheListNow(tx, found.section, now);
    const on = new Set<string>([PREP.key, ...pitches.map(({ id }) => `pitch:${id}`), ...lines.map(({ id }) => `choice:${id}`)]);
    if (sizes.some(({ key }) => !on.has(key))) return OFF_THE_LIST;
    for (const { key, sizes: asked } of sizes) {
      const { pitchId, choiceId } = toColumns(key);
      const pitch = pitches.find((one) => one.id === pitchId);
      const usual = usualSizes(key, pitch ? { solo: pitch.solo, credit: isTheirProject({ credit: pitch.credit, off: false }) } : null);
      const own = asked.min !== usual.min || asked.max !== usual.max;
      const set = { minPeople: own ? asked.min : null, maxPeople: own ? asked.max : null };
      // A new date would say that the pitch or the line itself changed.
      if (pitch) await tx.projectPitch.update({ where: { id: pitch.id }, data: { ...set, updatedAt: pitch.updatedAt }, select: { id: true } });
      else if (choiceId) await tx.projectChoice.update({ where: { id: choiceId }, data: { ...set, updatedAt: lines.find((line) => line.id === choiceId)!.updatedAt }, select: { id: true } });
      else await tx.section.update({ where: { id: sectionId }, data: { prepMin: set.minPeople, prepMax: set.maxPeople }, select: { id: true } });
    }
    await writeAudit(tx, { actorId, action: "project.list_changed", targetType: "section", targetId: sectionId, metadata: { sectionId, what: "sizes" } });
    return { ok: true };
  });
}
