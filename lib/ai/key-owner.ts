// Who owns one of the router's keys: a person or a team (docs/teams.md). Pure, so the pages can use it.

import type { ModelName } from "./models";

/** Where a team's hosted project uses its key. The same as `KeyEnvironment` in prisma/schema.prisma. */
export const KEY_ENVIRONMENTS = ["STAGING", "PRODUCTION"] as const;
export type KeyEnvironment = (typeof KEY_ENVIRONMENTS)[number];
export const ENVIRONMENT_LABELS: Record<KeyEnvironment, string> = { STAGING: "Staging", PRODUCTION: "Production" };

/** How many working keys one person can have, and one team. They share one set of limits, so more keys never means more use. */
export const MOST_KEYS = 5;
export const KEY_NAME_MAX = 30;

/** A person or a team that owns keys, or could. */
export type KeyHolder = {
  id: string;
  name: string;
  /** A person's GitHub login, or their email without one, and a team's cohort and semester. It tells two with one name apart. */
  handle: string;
  /** Why they can have a key. Null for someone who can't get another one, like a fellow who's an alum now. */
  as: "Fellow" | "Staff" | "TA" | "Instructor" | "Team" | null;
  /** The one who looks may make, link, stop and change their keys. */
  mine: boolean;
  /** The models they may use, for whoever handles their keys. */
  may?: readonly ModelName[];
  /** A team without a project. It keeps the keys it has, and can't get another one. */
  noProject?: true;
  /** The router's ids. */
  keys: string[];
  /** Only for a team: where it uses each of its keys, by the router's id. */
  environments?: Readonly<Record<string, KeyEnvironment>>;
  /** What they call the keys they made themselves, by the router's id. */
  names?: Readonly<Record<string, string>>;
};

/** Why such a team can't get a key. The pages and the routes say the same. */
export const TEAM_WITHOUT_PROJECT = "This team has no project, so it can't get a new key.";

export const isTeam = ({ as }: Pick<KeyHolder, "as">) => as === "Team";
/** Their name in a list that has people and teams. */
export const holderName = ({ name, as }: Pick<KeyHolder, "name" | "as">) => (isTeam({ as }) ? `${name} (team)` : name);
/** Whose key it is, for one key. A team's says where it's used. */
export function keyOwnerName(holder: KeyHolder, routerId: string): string {
  const environment = holder.environments?.[routerId];
  const name = holder.names?.[routerId];
  return [holderName(holder), ...(environment ? [ENVIRONMENT_LABELS[environment].toLowerCase()] : []), ...(name ? [name] : [])].join(", ");
}
