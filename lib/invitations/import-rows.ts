// What a CSV upload does to each address. Shared by the page and the server.

import type { Role } from "../roles";

/** What happens to one address. */
export type ImportRow =
  | { email: string; will: "invite" }
  /** They get the role, or they have it and only join the cohort or organization ("place"). */
  | { email: string; will: "add" | "place"; name: string; roles: Role[]; suspended: boolean; note: string | null }
  | { email: string; will: "nothing"; /** "closed" is an account that staff removed, and "admins-only" one that only an Admin may change. */ why: "has-role" | "cannot-combine" | "closed" | "admins-only"; name: string; roles: Role[] }
  /** An invitation that is still open. It stays as it is. */
  | { email: string; will: "nothing"; why: "invited"; roles: Role[] };

/** The addresses whose account an upload changes. */
export const accountsIn = (rows: ImportRow[]) => rows.filter(({ will }) => will === "add" || will === "place").map(({ email }) => email);
