// Who owns one of the router's keys: a person or a team (docs/teams.md). Pure, so the pages can use it.

/** Where a team's hosted project uses its key. The same as `KeyEnvironment` in prisma/schema.prisma. */
export const KEY_ENVIRONMENTS = ["STAGING", "PRODUCTION"] as const;
export type KeyEnvironment = (typeof KEY_ENVIRONMENTS)[number];
export const ENVIRONMENT_LABELS: Record<KeyEnvironment, string> = { STAGING: "Staging", PRODUCTION: "Production" };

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
  /** The router's ids. */
  keys: string[];
  /** Only for a team: where it uses each of its keys, by the router's id. */
  environments?: Readonly<Record<string, KeyEnvironment>>;
};

export const isTeam = ({ as }: Pick<KeyHolder, "as">) => as === "Team";
/** Their name in a list that has people and teams. */
export const holderName = ({ name, as }: Pick<KeyHolder, "name" | "as">) => (isTeam({ as }) ? `${name} (team)` : name);
/** Whose key it is, for one key. A team's says where it's used. */
export function keyOwnerName(holder: KeyHolder, routerId: string): string {
  const environment = holder.environments?.[routerId];
  return environment ? `${holderName(holder)}, ${ENVIRONMENT_LABELS[environment].toLowerCase()}` : holderName(holder);
}
