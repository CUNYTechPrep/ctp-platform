// What a team was drafted for: the pitch or the line of the voting list that it came from (`teams.pitchId`, `teams.choiceId`). Nothing of
// it is copied to the team, so it says what the pitch or the line says now, and goes when a pitch is withdrawn. Server only.

import { isPartner } from "../cohorts/partners";
import { notDroppedFrom } from "../cohorts/dropped";
import type { Db, Tx } from "../auth/store";
import type { TrackName } from "../permissions";
import { NO_NAME } from "../profiles/name";
import { PITCH } from "./on-the-list";
import { toColumns, type Picked, type StaffTeamFrom, type TeamChoice, type TeamFrom } from "./rules";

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

const HELD = { id: true, title: true, about: true, repoUrl: true, repoLabels: true, partners: { where: { place: { user: isPartner() } }, select: { userId: true } } } as const;
type Held = { id: string; title: string; about: string; repoUrl: string | null; repoLabels: string[]; partners: { userId: string }[] };
const heldBy = (choice: Held) => ({ ...ofChoice(choice), key: `choice:${choice.id}` as const, repoUrl: choice.repoUrl ?? "", repoLabels: choice.repoLabels, partners: choice.partners.map(({ userId }) => userId) });
const pitchedAs = (pitch: Pitched) => ({ ...ofPitch(pitch), key: `pitch:${pitch.id}` as const, repoUrl: "", repoLabels: [], partners: [] });

type Where = { cohortId: string; semesterId: string };
/** A pitch on a list of this track: its writer is in a section of it now. */
const onAList = ({ cohortId, semesterId }: Where, track: TrackName) => ({ live: true, offAt: null, item: { semesterId, track }, user: { status: "ACTIVE" as const, sectionMemberships: { some: { role: "FELLOW" as const, section: { semesterId, track } } }, ...notDroppedFrom(cohortId) } });

/** What's on the lists of these tracks, for a team that someone adds or changes by hand. The caller looks whose teams the reader may change. */
export async function choicesForTeams(db: Db, { cohortId, semesterId }: Where, tracks: readonly TrackName[]): Promise<TeamChoice[]> {
  const all = await Promise.all(
    tracks.map(async (track) => {
      const section = { semesterId, track };
      const [choices, pitches] = await Promise.all([
        db.projectChoice.findMany({ where: { hiddenAt: null, section }, orderBy: [{ position: "asc" }, { id: "asc" }], select: { ...HELD, sectionId: true } }),
        db.projectPitch.findMany({ where: onAList({ cohortId, semesterId }, track), orderBy: [{ title: "asc" }, { id: "asc" }], select: { ...WORDS, user: { select: { name: true, sectionMemberships: { where: { role: "FELLOW", section }, select: { sectionId: true } } } } } }),
      ]);
      return [
        ...pitches.flatMap((pitch): TeamChoice[] => pitch.user.sectionMemberships.map(({ sectionId }) => ({ ...pitchedAs(pitch), track, sectionId }))),
        ...choices.map(({ sectionId, ...choice }): TeamChoice => ({ ...heldBy(choice), track, sectionId })),
      ];
    }),
  );
  return all.flat();
}

/** Whether a team of this track can be for it: it's on a list now. */
export async function canBeFor(tx: Tx, key: Picked, { track, ...where }: Where & { track: TrackName }): Promise<boolean> {
  const { pitchId, choiceId } = toColumns(key);
  if (pitchId) return (await tx.projectPitch.count({ where: { id: pitchId, ...onAList(where, track) } })) > 0;
  return choiceId !== null && (await tx.projectChoice.count({ where: { id: choiceId, hiddenAt: null, section: { semesterId: where.semesterId, track } } })) > 0;
}

/** For whoever may change these teams, with what the team's form starts with. The caller looks whose teams they are. */
export async function fromForStaff(db: Db, teamIds: readonly string[]): Promise<Map<string, StaffTeamFrom>> {
  if (teamIds.length === 0) return new Map();
  const teams = await db.team.findMany({ where: cameFrom(teamIds), select: { id: true, formSaved: true, pitch: FROM.pitch, choice: { select: HELD } } });
  return new Map(
    teams.flatMap(({ id, formSaved, pitch, choice }): [string, StaffTeamFrom][] => {
      if (choice) return [[id, { ...heldBy(choice), fresh: !formSaved }]];
      // What someone with a closed account wrote is for CTP staff only, and this is for instructors too.
      return pitch?.live && pitch.user.status !== "CLOSED" ? [[id, { ...pitchedAs(pitch), fresh: !formSaved }]] : [];
    }),
  );
}
