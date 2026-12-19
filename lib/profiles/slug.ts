// Profile slugs: the public URL segment for /people/[slug]. Pure functions, unit tested.

export const SLUG_MIN = 3;
export const SLUG_MAX = 40;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** True when the value is a valid slug: lowercase letters, digits and single hyphens between them. */
export function isValidSlug(value: string): boolean {
  return value.length >= SLUG_MIN && value.length <= SLUG_MAX && SLUG_PATTERN.test(value);
}

/**
 * A slug from a display name: ASCII, lowercase, words joined by hyphens, at most
 * SLUG_MAX characters. Accents are folded (Zoë becomes zoe). A name with no
 * usable characters falls back to "member". The result may still be too short
 * (for example "Al"), so callers pad it with the fallback when needed.
 */
export function slugFromName(name: string, fallback = "member"): string {
  const folded = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
  const base = folded.length >= SLUG_MIN ? folded : fallback;
  return base;
}

/** Candidate for the nth collision: base, base-2, base-3, ... The suffix counts toward SLUG_MAX. */
export function slugCandidate(base: string, attempt: number): string {
  if (attempt <= 1) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/g, "")}${suffix}`;
}

/**
 * First free slug for a base: tries base, base-2, ... until isTaken is false.
 * isTaken is a callback so the database lookup stays out of this file. A cap
 * stops a runaway loop; hitting it is an error, not a silent fallback.
 */
export async function pickAvailableSlug(base: string, isTaken: (slug: string) => Promise<boolean>, maxAttempts = 200): Promise<string> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const candidate = slugCandidate(base, attempt);
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error("could not find a free profile slug");
}
