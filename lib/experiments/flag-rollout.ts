// A flag's rollout: what it says, and what may be asked. For the page and the server, so nothing here reads anything.

import { z } from "zod";

import { ROLE_LABELS, ROLES, type Role } from "../roles";

export type Rollout = { enabled: boolean; /** 0 to 100. */ percent: number; /** Empty is every role. */ roles: Role[] };

/** Everyone, also visitors who aren't signed in. */
export const isForAll = ({ enabled, percent, roles }: Rollout) => enabled && percent >= 100 && roles.length === 0;

/** "Off", "Everyone", "25% of everyone" or "Fellow and Mentor, 50%". */
export function rolloutInWords(rollout: Rollout): string {
  if (!rollout.enabled) return "Off";
  if (isForAll(rollout)) return "Everyone";
  if (rollout.roles.length === 0) return `${rollout.percent}% of everyone`;
  const roles = new Intl.ListFormat("en", { type: "conjunction" }).format(rollout.roles.map((role) => ROLE_LABELS[role]));
  return rollout.percent >= 100 ? roles : `${roles}, ${rollout.percent}%`;
}

export const FLAG_KEY = /^[a-z][a-z0-9_]{2,59}$/;
export const newFlagSchema = z
  .object({
    key: z.string().regex(FLAG_KEY, "Use small letters, digits and _, like events_waitlist."),
    description: z.string().trim().min(1, "Say what it turns on.").max(200, "Keep it under 200 characters."),
  })
  .strict();

/** Off needs only the key, so that nothing gets in its way. A rollout says which one the page showed, so nobody undoes a newer one. */
export const flagChangeSchema = z.union([
  z.object({ key: z.string().regex(FLAG_KEY), off: z.literal(true) }).strict(),
  z
    .object({
      key: z.string().regex(FLAG_KEY),
      percent: z.number().int().min(1).max(100),
      roles: z.array(z.enum(ROLES)).max(ROLES.length).transform((roles) => ROLES.filter((role) => roles.includes(role))),
      seen: z.iso.datetime(),
    })
    .strict(),
]);
export type FlagChange = z.infer<typeof flagChangeSchema>;
