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
 * A slug with a random hex suffix (8 characters), used once the numbered
 * candidates are all taken. The base is shortened so the result stays within SLUG_MAX.
 */
export function slugWithRandomSuffix(base: string, token: string): string {
  const suffix = `-${token}`;
  return `${base.slice(0, SLUG_MAX - suffix.length).replace(/-+$/g, "")}${suffix}`;
}

/** The slug of someone who has no name yet. It is random and not from their email, because other people can see it. */
export const slugWithoutName = (randomToken: () => string = randomHexToken) => slugWithRandomSuffix("member", randomToken());
export const isSlugWithoutName = (slug: string) => /^member-[0-9a-f]{8}$/.test(slug);

const RANDOM_TOKEN_TRIES = 3;

/**
 * First free slug for a base: tries base, base-2, ... until isTaken is false.
 * isTaken is a callback so the database lookup stays out of this file. When the
 * numbered candidates run out (a popular name, for example 200 members named
 * "Sam"), a few random-suffix slugs are tried, so sign-in does not fail for one
 * account. randomToken is injectable for tests. Only if those are taken too is
 * it an error.
 */
export async function pickAvailableSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
  maxAttempts = 200,
  randomToken: () => string = randomHexToken,
): Promise<string> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const candidate = slugCandidate(base, attempt);
    if (!(await isTaken(candidate))) return candidate;
  }
  for (let attempt = 0; attempt < RANDOM_TOKEN_TRIES; attempt += 1) {
    const candidate = slugWithRandomSuffix(base, randomToken());
    if (!(await isTaken(candidate))) return candidate;
  }
  throw new Error("could not find a free profile slug");
}

function randomHexToken(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}
