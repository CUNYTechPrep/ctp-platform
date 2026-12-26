// Profile input rules, shared by the editor (client, react-hook-form + zod) and
// the PUT /api/me/profile route (server). The server never trusts the client:
// it parses the body with the same schema. Pure, unit tested.

import { z } from "zod";

import { nameSchema } from "./name";
import { isValidSlug, SLUG_MAX, SLUG_MIN } from "./slug";
import { PROFILE_VISIBILITIES } from "./visibility";

export const LIMITS = {
  headline: 120,
  bio: 1000,
  pronouns: 40,
  location: 80,
  url: 200,
  skill: 30,
  skills: 15,
} as const;

/**
 * http or https with a host, written with an explicit "//" after the scheme.
 * new URL() alone accepts "https:example.com", which browsers render as a relative
 * path, so the prefix is checked on the raw text (case-insensitive) as well.
 * Rejects javascript:, data:, mailto: and anything unparseable.
 */
export function isHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be ${max} characters or fewer.`);

const optionalUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(LIMITS.url, `${label} must be ${LIMITS.url} characters or fewer.`)
    .refine((value) => value === "" || isHttpUrl(value), `${label} must start with http:// or https://.`);

export const skillSchema = z
  .string()
  .trim()
  .min(1, "Skills cannot be blank.")
  .max(LIMITS.skill, `Keep each skill under ${LIMITS.skill} characters.`);

/** Normalises a list of skills: trims, drops blanks, removes case-insensitive duplicates, keeps order. */
export function normalizeSkills(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    if (value === "") continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export const profileSchema = z.object({
  name: nameSchema,
  slug: z
    .string()
    .trim()
    .min(SLUG_MIN, `The address must be at least ${SLUG_MIN} characters.`)
    .max(SLUG_MAX, `The address must be ${SLUG_MAX} characters or fewer.`)
    .refine(isValidSlug, "Use lowercase letters, numbers and single hyphens, for example ada-lovelace."),
  headline: optionalText(LIMITS.headline, "Headline"),
  bio: optionalText(LIMITS.bio, "Bio"),
  pronouns: optionalText(LIMITS.pronouns, "Pronouns"),
  location: optionalText(LIMITS.location, "Location"),
  websiteUrl: optionalUrl("Website"),
  linkedinUrl: optionalUrl("LinkedIn"),
  githubUrl: optionalUrl("GitHub"),
  skills: z
    .array(skillSchema)
    .max(LIMITS.skills, `Add at most ${LIMITS.skills} skills.`),
  visibility: z.enum(PROFILE_VISIBILITIES, { message: "Choose who can see this profile." }),
});

export type ProfileInput = z.infer<typeof profileSchema>;

/**
 * PUT /api/me/profile body: the form values plus the updatedAt the editor loaded.
 * The save applies only if the profile still has that version (see saveProfile).
 */
export const profileSaveSchema = profileSchema.extend({
  expectedUpdatedAt: z.iso.datetime({ message: "Reload the page and try again." }),
});

/** Database values for a parsed profile: blank text becomes null, skills are normalised. The name is on the user, so it is not here. */
export function profileData(input: ProfileInput) {
  const blankToNull = (value: string) => (value === "" ? null : value);
  return {
    slug: input.slug,
    headline: blankToNull(input.headline),
    bio: blankToNull(input.bio),
    pronouns: blankToNull(input.pronouns),
    location: blankToNull(input.location),
    websiteUrl: blankToNull(input.websiteUrl),
    linkedinUrl: blankToNull(input.linkedinUrl),
    githubUrl: blankToNull(input.githubUrl),
    skills: normalizeSkills(input.skills),
    visibility: input.visibility,
  };
}
