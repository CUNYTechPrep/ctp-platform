// Invitation input rules, shared by the admin form (client) and POST
// /api/admin/invitations (server). Pure, unit tested.

import { z } from "zod";

import { ROLES } from "../roles";

export const EXPIRY_DEFAULT_DAYS = 14;
export const EXPIRY_MAX_DAYS = 90;
export const EMAIL_MAX = 254;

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
    role: z.enum(ROLES, { message: "Choose a role." }),
    cohortId: z.string().trim().max(64),
    organizationId: z.string().trim().max(64),
    expiresInDays: z
      .number({ message: "Enter a number of days." })
      .int("Use a whole number of days.")
      .min(1, "The invitation must last at least 1 day.")
      .max(EXPIRY_MAX_DAYS, `The invitation can last at most ${EXPIRY_MAX_DAYS} days.`),
  })
  .refine((value) => value.email !== "" || value.githubLogin !== "", {
    message: "Add an email address, a GitHub login, or both.",
    path: ["email"],
  });

export type InvitationInput = z.infer<typeof invitationSchema>;

export function invitationExpiry(now: Date, days: number): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
