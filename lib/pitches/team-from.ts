// What a team was drafted for: the pitch or the line of the voting list that it came from (`teams.pitchId`, `teams.choiceId`). Nothing of
// it is copied to the team, so it says what the pitch or the line says now, and goes when a pitch is withdrawn. Server only.

import { isPartner } from "../cohorts/partners";
import { notDroppedFrom } from "../cohorts/dropped";
import type { Db } from "../auth/store";
import { NO_NAME } from "../profiles/name";
import { PITCH } from "./on-the-list";
import type { StaffTeamFrom, TeamFrom } from "./rules";

const { updatedAt: _at, ...WORDS } = PITCH;
const FROM = { pitch: { select: { ...WORDS, live: true, offAt: true, userId: true, user: { select: { name: true, status: true } } } }, choice: { select: { title: true, about: true } } } as const;
/** The teams among these that came from something. */
const cameFrom = (teamIds: readonly string[]) => ({ id: { in: [...teamIds] }, noProject: false, OR: [{ pitchId: { not: null } }, { choiceId: { not: null } }] });

type Pitched = { id: string; title: string; problem: string; audience: string; canDo: string[]; solo: boolean; lookingFor: string; user: { name: string } };
const ofPitch = ({ id: _id, title, problem, audience, canDo, solo, lookingFor, user }: Pitched): TeamFrom => ({ title, by: user.name.trim() || NO_NAME, about: "", pitch: { title, problem, audience, canDo, solo, lookingFor } });
const ofChoice = ({ title, about }: { title: string; about: string }): TeamFrom => ({ title, by: null, about, pitch: null });

/**
 * For the fellows on the team. A pitch has the readers it always has: the fellows of the section its writer is in now, while it's on the
 * list. So a teammate from another section doesn't get it.
 */
export async function fromForFellow(db: Db, userId: string, teamIds: readonly string[]): Promise<Map<string, TeamFrom>> {
  const teams = await db.team.findMany({ where: { ...cameFrom(teamIds), members: { some: { userId, leftAt: null } } }, select: { id: true, cohortId: true, semesterId: true, track: true, ...FROM } });
  const from = new Map<string, TeamFrom>();
  for (const { id, cohortId, semesterId, track, pitch, choice } of teams) {
    if (choice) from.set(id, ofChoice(choice));
    if (!pitch?.live || pitch.offAt !== null) continue;
    const theirs = { semesterId, track, members: { some: { userId, role: "FELLOW" as const } } };
    if ((await db.user.count({ where: { id: pitch.userId, status: "ACTIVE", sectionMemberships: { some: { role: "FELLOW", section: theirs } }, ...notDroppedFrom(cohortId) } })) > 0) from.set(id, ofPitch(pitch));
  }
  return from;
}

/** For whoever may change these teams, with what the team's form starts with. The caller looks whose teams they are. */
export async function fromForStaff(db: Db, teamIds: readonly string[]): Promise<Map<string, StaffTeamFrom>> {
  if (teamIds.length === 0) return new Map();
  const teams = await db.team.findMany({ where: cameFrom(teamIds), select: { id: true, formSaved: true, pitch: FROM.pitch, choice: { select: { ...FROM.choice.select, repoUrl: true, repoLabels: true, partners: { where: { place: { user: isPartner() } }, select: { userId: true } } } } } });
  return new Map(
    teams.flatMap(({ id, formSaved, pitch, choice }): [string, StaffTeamFrom][] => {
      if (choice) return [[id, { ...ofChoice(choice), fresh: !formSaved, repoUrl: choice.repoUrl ?? "", repoLabels: choice.repoLabels, partners: choice.partners.map((partner) => partner.userId) }]];
      // What someone with a closed account wrote is for CTP staff only, and this is for instructors too.
      return pitch?.live && pitch.user.status !== "CLOSED" ? [[id, { ...ofPitch(pitch), fresh: !formSaved, repoUrl: "", repoLabels: [], partners: [] }]] : [];
    }),
  );
}
