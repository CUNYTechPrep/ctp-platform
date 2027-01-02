// What the browser may send about a team, and a few numbers and types. Pure, shared by the pages and the routes.

import { z } from "zod";

import { TRACKS } from "../permissions";
import { pickSchema, PREP } from "../pitches/rules";
import { TERMS } from "../semesters";

/** More people than this get a note, and nothing stops it. */
export const USUAL_SIZE = 5;

/** One repo on GitHub: an owner and a name, and nothing after them. */
const REPO = /^https:\/\/github\.com\/[a-z\d](?:[a-z\d-]{0,38})\/(?!\.{1,2}$)[\w.-]{1,100}$/i;

const id = z.string().min(1).max(64);

/** Empty is none. */
export const repoUrlSchema = z.union([z.literal(""), z.string().trim().regex(REPO, "That has to be the address of one repo, like https://github.com/owner/name.")]);
export const repoLabelsSchema = z.array(z.string().trim().toLowerCase().min(1).max(50, "GitHub's labels have at most 50 characters.")).max(10, "Add up to 10 labels.").transform((labels) => [...new Set(labels)]);
export const partnersSchema = z.array(id).max(20, "Pick up to 20 partners.");

/** What someone typed about a repo, as those take it. */
export const toRepoUrl = (typed: string) => typed.trim().replace(/(\.git)?\/?$/, "");
export const toRepoLabels = (typed: string) => typed.split(",").map((label) => label.trim()).filter(Boolean);

const teamFields = z.strictObject({
  /** Null for a new one. */
  id: id.nullable(),
  cohortId: id,
  /** The semester it works in. It stays too. */
  term: z.enum(TERMS),
  /** It stays what it was when the team was added. */
  track: z.enum(TRACKS, { message: "Pick a track." }),
  /** Empty is only for a team without a project. */
  name: z.string().trim().max(60, "Keep the name under 60 characters."),
  sectionId: id.nullable(),
  /** For fellows who do interview prep instead. Left out, it stays as it is. */
  noProject: z.boolean().optional(),
  /** The EPL partners who see it, all of them. Left out, they stay as they are. */
  partners: partnersSchema.optional(),
  project: z.string().trim().max(200, "Keep it under 200 characters."),
  projectUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, message: "That has to be an address that starts with https://." }).max(300, "That address is too long.")]),
  /** It plans its sprints here. Left out, it stays as it is. */
  plansHere: z.boolean().optional(),
  /** Its fellows can open the Planning board. Only for a team that plans here and has no partner. Left out, it stays as it is. */
  brainstorms: z.boolean().optional(),
  /** The pitch or the choice that it's for, so its fellows can read it. Null for nothing. Left out, it stays as it is. */
  madeFor: pickSchema.refine((key) => key !== PREP.key, "Pick a project.").nullable().optional(),
  /** Left out, it stays as it is. */
  repoUrl: repoUrlSchema.optional(),
  /** For a repo that several teams share. Left out, they stay as they are. */
  repoLabels: repoLabelsSchema.optional(),
});
export const teamSchema = teamFields.refine(({ name, noProject }) => name !== "" || noProject === true, {
  path: ["name"],
  message: "Give it a name.",
  // Also when something else is wrong, so a form shows every problem at once.
  when: ({ value }) => typeof value === "object" && value !== null,
});
export type TeamInput = z.infer<typeof teamSchema>;

/** What a team without a project is called until someone gives it a name. */
export const UNASSIGNED = "Unassigned";
/** The first name that no other team of the semester has: Unassigned, then Unassigned 2. */
export function unassignedName(taken: readonly string[]): string {
  const names = new Set(taken.map((name) => name.trim().toLowerCase()));
  let number = 1;
  const name = () => (number === 1 ? UNASSIGNED : `${UNASSIGNED} ${number}`);
  while (names.has(name().toLowerCase())) number += 1;
  return name();
}

/** What such a team has. The form, the page of picks and the help say the same. */
export const NO_PROJECT_HAS = "homework badges, and no project page, milestones or roles";

export const teamMemberSchema = z.strictObject({ teamId: id, userId: id, member: z.boolean() });

/** Whether there's anything to put on a project's public page. */
export const hasProject = ({ project, projectUrl, repoUrl }: { project: string; projectUrl: string | null; repoUrl: string | null }) => project !== "" || projectUrl !== null || repoUrl !== null;

/** The public page of a team's project. Nothing on the site lists them. */
export const projectPage = (teamId: string) => `/projects/${teamId}`;

/** What's on that page. The form, the dashboard and the help say the same. */
export const PUBLIC_SEES = "the team's name, its project with its links, and whoever on the team has a public profile";

/** What a partner who's linked to a team sees of it. The page, the form and the help say the same. */
export const PARTNER_SEES = "the team's name, its project with its links, and the names of who's on it now, with the pictures and profiles that members can open";
