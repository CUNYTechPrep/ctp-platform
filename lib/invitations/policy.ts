// Which sign-in method an invitation's target must support for its role.
// Built on lib/auth/policy.ts (the sign-in rules), so the admin form and the
// sign-in code cannot disagree. Pure, unit tested.
//
// - An invitation with no email and no GitHub login is refused (also a DB CHECK).
// - Recruiters and guests have no accounts, so nobody can be invited as one.
// - A role that signs in only by magic link (EPL_PARTNER) needs an email. A
//   GitHub login alone can never sign in for that role: blocked.
// - A role that signs in only with GitHub (FELLOW, STAFF) can use an email-only
//   invitation, but only through GitHub with a verified GitHub email that matches.
//   Magic links are refused for that role. Warned, not blocked.
// - A GitHub login on a magic-link-only role is never used. Warned.
// - MENTOR and ALUMNI may use either method. No warning.

import { allowedMethods } from "../auth/policy";
import { ROLE_LABELS, type AccountRole } from "../roles";

export type InvitationTarget = {
  role: AccountRole;
  email: string | null;
  githubLogin: string | null;
};

export type TargetCheck = {
  /** Blocking problems. The invitation must not be created. */
  errors: string[];
  /** Things staff should know. The invitation can still be created. */
  warnings: string[];
};

export function checkInvitationTarget(target: InvitationTarget): TargetCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const methods = allowedMethods(target.role);
  const label = ROLE_LABELS[target.role];
  const hasGithub = methods.includes("github");
  const hasMagicLink = methods.includes("magic-link");

  if (!target.email && !target.githubLogin) {
    errors.push("Add an email address, a GitHub login, or both.");
  }

  if (!hasGithub && target.githubLogin) {
    warnings.push(`${label} accounts sign in by email link, so the GitHub login on this invitation will not be used.`);
  }

  if (hasMagicLink && !hasGithub && !target.email) {
    errors.push(`${label} accounts sign in by email link. Add the email address for this invitation.`);
  }

  if (hasGithub && !hasMagicLink && target.email && !target.githubLogin) {
    warnings.push(
      `${label} accounts sign in with GitHub. An email-only invitation works only when the person's verified GitHub email matches this address. Add their GitHub login to be sure.`,
    );
  }

  return { errors, warnings };
}
