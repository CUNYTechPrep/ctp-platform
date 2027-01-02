// Teams that staff connected, because they build one app or help each other: what the browser may send, and which teams can be connected. Pure, shared by the pages and the routes.

import { z } from "zod";

import type { TeamLinkKind } from "../../generated/prisma/enums";
import { TERMS } from "../semesters";

/** What connects them. A team is in one app at most, and can help more than one group of teams. */
export const LINK_KINDS = ["APP", "HELP"] as const satisfies readonly TeamLinkKind[];
export const KIND_NAMES: Record<TeamLinkKind, string> = { APP: "Same app", HELP: "Help each other" };
export const KIND_ABOUT: Record<TeamLinkKind, string> = {
  APP: "They build one app together, in one repo or in more than one. A team can be in one app.",
  HELP: "They review each other's pull requests, and each has its own project. A team can have more than one of these, and be in an app too. More than two or three takes more time than a team has.",
};

const id = z.string().min(1).max(64);

export const sharedProjectSchema = z
  .strictObject({
    /** Null for a new one. */
    id: id.nullable(),
    cohortId: id,
    /** Its teams are all of this semester. */
    term: z.enum(TERMS),
    kind: z.enum(LINK_KINDS),
    name: z.string().trim().min(1, "Give it a name.").max(60, "Keep the name under 60 characters."),
    about: z.string().trim().min(1, "Say in one line what connects them.").max(200, "Keep it under 200 characters.").regex(/^[^\r\n]*$/, "Keep it to one line."),
    /** All of them. None ends the sharing. */
    teams: z.array(id).max(20, "Pick up to 20 teams.").transform((teams) => [...new Set(teams)]),
    /** Only ends the sharing. The name and the line stay as they are by then, also when someone changed them since this page was opened. */
    stop: z.literal(true).optional(),
    /** Its teams when the window was opened, so an old window doesn't undo what someone else did. */
    was: z.array(id).max(20).optional(),
  })
  .refine(({ id, teams, stop }) => (stop && id !== null && teams.length === 0) || (!stop && (teams.length >= 2 || (id !== null && teams.length === 0))), { path: ["teams"], message: "Pick at least two teams." });
export type SharedProjectInput = z.infer<typeof sharedProjectSchema>;

const HELP_SEES = "each other's names and projects, a link to each repo, and its open pull requests with whether they're drafts or have a review";
/** What a team sees of the others. The staff's page, the form and the help say the same, and docs/privacy.md is where it's promised. */
export const SHARED_SEES: Record<TeamLinkKind, string> = {
  HELP: HELP_SEES,
  APP: `${HELP_SEES}. They also see a timeline of each team's features: what they're called, when they're due, whether they're done, and the title of an issue that one waits for. Where a team has the Planning board, that team and the AI there also get the titles of these teams' issues`,
};
/** What stays with each team. */
const KEEPS = "What's in a private repo stays with its team, unless the teams share that repo. The link to it doesn't show either when the repo has CTP's GitHub app. Without the app we can't tell that it's private, so the link shows, and GitHub opens it only for people who may see it. Of a team with an EPL partner only the project and that link show, and no pull requests or features. Nobody's name is with any of it. The other teams don't get a team's people, homework, plan, standup notes or keys. Web dev teams' badges are on Sprint recap, connected or not.";
export const SHARED_KEEPS: Record<TeamLinkKind, string> = { APP: KEEPS, HELP: `They don't get a timeline, or what the others' issues are called. ${KEEPS}` };

export type TeamToShare = { name: string; /** The ids of the EPL partners who see it. */ partners: readonly string[] };

/** Whether these teams can share: all of them have the same EPL partners, or none has one. What a partner's team does is only for that partner's teams. */
export function samePartners(teams: readonly TeamToShare[]): boolean {
  const as = teams.map(({ partners }) => [...new Set(partners)].sort().join(" "));
  return as.every((one) => one === as[0]);
}
export const OTHER_PARTNERS = "A team with an EPL partner can only be connected with teams of the same partner.";
