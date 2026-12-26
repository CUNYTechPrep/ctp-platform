// The name people see. GitHub sign-in brings one, and people who sign in by email
// type theirs in the profile editor. Pure, unit tested.

import { z } from "zod";

export const NAME_MAX = 80;

/** Shown where someone has no name yet. Never their email. */
export const NO_NAME = "New member";

/** One line, with single spaces and nothing invisible that could make two names look the same. */
const oneLine = (value: string) => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();

export const nameSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(1, "Add your name, so people know who you are.")
      // Counted as nameFromGitHub cuts, so a name it kept can always be saved again.
      .refine((name) => Array.from(name).length <= NAME_MAX, `Name must be ${NAME_MAX} characters or fewer.`),
  );

/** A name from GitHub, as we keep it. Nobody can fix it on the way in, so it is cut to fit. */
export function nameFromGitHub(value: unknown): string {
  return typeof value === "string" ? Array.from(oneLine(value)).slice(0, NAME_MAX).join("").trim() : "";
}
