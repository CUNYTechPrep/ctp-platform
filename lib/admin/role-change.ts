// What staff can do to someone's roles. Pure, shared by the People page, the
// invitation forms and the route.

import { z } from "zod";

import { canCombine, methodsFor } from "../auth/policy";
import { ACCOUNT_ROLES, ROLES, type Role } from "../roles";

/** A change says what the page showed, so nobody undoes a change they haven't seen. A cohort and an organization are only ever added. */
export const roleChangeSchema = z
  .object({
    userId: z.string().min(1).max(64),
    from: z.array(z.enum(ROLES)).min(1).max(ROLES.length),
    to: z.array(z.enum(ACCOUNT_ROLES)).min(1, "Everyone needs at least one role.").max(ACCOUNT_ROLES.length),
    cohortId: z.string().trim().max(64).default(""),
    organizationId: z.string().trim().max(64).default(""),
  })
  .strict();
export type RoleChange = z.input<typeof roleChangeSchema>;

export const sameRoles = (a: readonly Role[], b: readonly Role[]) => new Set(a).size === new Set(b).size && a.every((role) => b.includes(role));

export const CANNOT_COMBINE = "EPL partners sign in only by email link, and fellows and staff only with GitHub. So one account can't have both.";

/** Why this change can't be made, or null. */
export function roleChangeProblem({ from, to, isSelf }: { from: readonly Role[]; to: readonly Role[]; isSelf: boolean }): string | null {
  if (to.length === 0) return "Everyone needs at least one role.";
  if (!canCombine(to)) return CANNOT_COMBINE;
  if (isSelf && from.includes("STAFF") && !to.includes("STAFF")) return "You can't take the Staff role away from yourself. Ask someone else on staff.";
  return null;
}

/** A way of signing in that they'd lose. They're signed out then, because they may have come in that way. */
export const losesMethod = (from: readonly Role[], to: readonly Role[]) => methodsFor(from).some((method) => !methodsFor(to).includes(method));

/** What staff should know when that happens, or null. */
export function signInNote(from: readonly Role[], to: readonly Role[], email: string): string | null {
  if (!losesMethod(from, to)) return null;
  return methodsFor(to).includes("github")
    ? `They'll be signed out, and can only sign in with GitHub from now on. If they haven't used it here yet, ${email} has to be a verified email on their GitHub account.`
    : `They'll be signed out, and can only sign in with an email link to ${email} from now on.`;
}

export const STAFF_NOTE = "Staff can open every admin page, see every profile, invite people and change anyone's roles.";
