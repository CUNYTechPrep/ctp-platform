// Invitation input rules, shared by the admin forms (client) and the routes
// under /api/admin/invitations (server). Pure, unit tested.

import { z } from "zod";

import { ROLES } from "../roles";
import { extrasFields, NO_EXTRAS } from "./extras";

export const EXPIRY_DEFAULT_DAYS = 14;
export const EXPIRY_MAX_DAYS = 90;
export const EMAIL_MAX = 254;
/** Addresses in one CSV upload. */
export const IMPORT_MAX = 500;
/** Invitations emailed in one request. The page sends more in turns. */
export const EMAIL_BATCH_MAX = 20;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// GitHub logins: letters, digits and single hyphens, no leading or trailing hyphen, at most 39 characters.
const GITHUB_LOGIN_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i;

/** Lowercase, trimmed. A leading "@" is removed from GitHub logins. Returns null for blank. */
export function normalizeEmailInput(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim().toLowerCase();
  return trimmed === "" ? null : trimmed;
}

export function normalizeGithubInput(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim().replace(/^@/, "").toLowerCase();
  return trimmed === "" ? null : trimmed;
}

/** The same check as asking for a sign-in link, so an address that passes can sign in. */
const signInEmail = z.email().max(EMAIL_MAX);

export function isSignInEmail(value: string): boolean {
  return signInEmail.safeParse(value).success;
}

/** What an invitation gives, whoever it is for. */
const grantFields = {
  role: z.enum(ROLES, { message: "Choose a role." }),
  cohortId: z.string().trim().max(64),
  organizationId: z.string().trim().max(64),
  expiresInDays: z
    .number({ message: "Enter a number of days." })
    .int("Use a whole number of days.")
    .min(1, "The invitation must last at least 1 day.")
    .max(EXPIRY_MAX_DAYS, `The invitation can last at most ${EXPIRY_MAX_DAYS} days.`),
};

export const invitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .max(EMAIL_MAX, `Keep the email under ${EMAIL_MAX} characters.`)
      .refine((value) => value === "" || EMAIL_PATTERN.test(value), "Enter a valid email address."),
    githubLogin: z
      .string()
      .trim()
      .max(40, "A GitHub login is at most 39 characters.")
      .refine(
        (value) => value === "" || GITHUB_LOGIN_PATTERN.test(value.replace(/^@/, "")),
        "Enter a GitHub login: letters, numbers and single hyphens.",
      ),
    ...grantFields,
    /** What goes with the role. A page from before this was there sends none. */
    staffRoles: extrasFields.staffRoles.default(NO_EXTRAS.staffRoles),
    extraPermissions: extrasFields.extraPermissions.default(NO_EXTRAS.extraPermissions),
    instructorTracks: extrasFields.instructorTracks.default(NO_EXTRAS.instructorTracks),
    taTracks: extrasFields.taTracks.default(NO_EXTRAS.taTracks),
  })
  .refine((value) => value.email !== "" || value.githubLogin !== "", {
    message: "Add an email address, a GitHub login, or both.",
    path: ["email"],
  });

export type InvitationInput = z.infer<typeof invitationSchema>;
export type InvitationFormInput = z.input<typeof invitationSchema>;

/** Many people at once, from a CSV file. They all get the same role, cohort and organization. */
export const importSchema = z.object({
  emails: z
    .array(z.string().trim().toLowerCase().pipe(signInEmail))
    .min(1, "Choose a CSV file with at least one email address.")
    .max(IMPORT_MAX, `Invite at most ${IMPORT_MAX} people at a time.`),
  ...grantFields,
  /** What the answer to the first request called its preview. Null asks for that preview, and saves nothing. */
  seen: z.string().max(64).nullable(),
});

export type ImportInput = z.infer<typeof importSchema>;

export const emailInvitationsSchema = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(EMAIL_BATCH_MAX) }).strict();

export function invitationExpiry(now: Date, days: number): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
