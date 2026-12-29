// A change of several people at once from the People page: what the browser may send, and what comes back. Pure.

import { z } from "zod";

import type { Refused } from "../ai/router-change";
import type { Fit } from "../ai/backends";
import { changesSomething, grantFields, PICK_MODELS } from "../ai/models";
import { TRACKS, type TrackName } from "../permissions";
import { TERMS, type TermName } from "../semesters";
import { TEACHING_ROLES } from "../teaching";
import { auditNoteSchema } from "./audit-note";
import { FILTERS } from "./people-filters";

/** The most people in one change. */
export const MOST_PEOPLE = 300;
/** A team is a few people, so more than this is a mistake. */
export const MOST_ON_A_TEAM = 20;
/** Each one is a change of its own, and no track has more instructors and TAs than this. */
export const MOST_TEACHING = 50;

const id = z.string().min(1).max(64);
const filters = z.strictObject({ q: z.string().max(80), ...z.strictObject(FILTERS).partial().shape });
/** The ones that were ticked, or everyone who matches. The second is only for looking: saving takes the people that were shown. */
const people = z.union([z.strictObject({ ids: z.array(id).min(1).max(MOST_PEOPLE) }), z.strictObject({ filters })]);
export const batchSchema = z.discriminatedUnion("what", [
  z.strictObject({ what: z.literal("backend"), people, /** Null for the usual ones. */ backend: z.string().regex(/^anthropic:[a-z0-9]{1,20}$/).nullable(), note: auditNoteSchema }),
  z.strictObject({ what: z.literal("track"), people, term: z.enum(TERMS), track: z.enum(TRACKS), note: auditNoteSchema }),
  z.strictObject({ what: z.literal("team"), people, teamId: id }),
  z.strictObject({ what: z.literal("teaching"), people, role: z.enum(TEACHING_ROLES), track: z.enum(TRACKS), /** Or it's taken away. */ add: z.boolean() }),
  z.strictObject({ what: z.literal("models"), people, ...grantFields, note: auditNoteSchema }).refine(changesSomething, PICK_MODELS),
]);
/** The same change of models, for teams. */
export const teamModelsSchema = z.strictObject({ teams: z.array(id).min(1).max(MOST_PEOPLE), ...grantFields, note: auditNoteSchema }).refine(changesSomething, PICK_MODELS);
export type Batch = z.infer<typeof batchSchema>;

/** What happens to one person. `skip` is why nothing does, and `now` is how it is before the change. */
export type BatchPlan = { id: string; name: string; now: string | null; skip: string | null };
/** After saving, `people` says who changed: everyone without a `skip`. */
export type BatchResult = { ok: true; people: BatchPlan[]; warnings?: Fit[] } | (Refused & { people?: BatchPlan[] });

/** Rules say "Nothing changed." after a reason, which is about one person here. */
export const reasonOnly = (message: string) => message.replace(/ Nothing changed\.$/, "");

/** What someone on staff can change for several people. The page has it only to show the right buttons. */
export type BatchChoices = {
  /** Null when they can't move anyone's key. `why` is why one can't be picked. */
  backends: { id: string; name: string; why: string | null }[] | null;
  /** They handle someone's keys, so they can say which models those people may use. */
  models: boolean;
  /** Where they may put a fellow, and the semester that's picked first. */
  tracks: TrackName[];
  term: TermName;
  teams: { id: string; name: string; semester: string }[];
  /** Whose instructors and TAs they manage. */
  teaching: TrackName[];
};
export const canBatch = ({ backends, models, tracks, teams, teaching }: BatchChoices) => backends !== null || models || tracks.length > 0 || teams.length > 0 || teaching.length > 0;
