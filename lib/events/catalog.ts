// Every event the platform writes, with a schema for its properties.
//
// To add an event: add an entry here in the same PR that writes it, with a
// one-line description and a zod schema for its properties. recordEvent()
// refuses names that are not here, and properties that do not match.
//
// Properties are for the Data teams, so they never hold personal data: no
// names, emails, logins, free text, links or anything a person typed about
// themselves. Use ids, enums, counts and yes/no flags. A test checks that no
// property name in this file looks personal.

import { z } from "zod";
import { ROLES } from "../roles";

const role = z.enum(ROLES);
const signInMethod = z.enum(["github", "magic_link"]);
const visibility = z.enum(["PUBLIC", "PLATFORM", "PRIVATE"]);

export const EVENT_CATALOG = {
  "core.user.signed_in": {
    description: "A person finished signing in.",
    subject: "user",
    properties: z.object({ method: signInMethod, role }).strict(),
  },
  "core.profile.updated": {
    description: "A person saved their own profile.",
    subject: "profile",
    properties: z
      .object({
        visibility,
        skillCount: z.number().int().min(0),
        hasBio: z.boolean(),
        hasLinkedin: z.boolean(),
      })
      .strict(),
  },
  "core.profile.viewed": {
    description: "Someone opened a profile page. viewerRole is null for logged-out visitors.",
    subject: "profile",
    properties: z.object({ viewerRole: role.nullable() }).strict(),
  },
  "core.invitation.accepted": {
    description: "An invitation was used at sign-in and granted its role.",
    subject: "invitation",
    properties: z.object({ role }).strict(),
  },
  "core.email.requested": {
    description: "A feature asked for an email to someone. It's what the limit per person counts, so it's written before the email goes out.",
    subject: "user",
    properties: z.object({}).strict(),
  },
  "experiments.exposure.logged": {
    description:
      "A unit met an experiment for the first time (lib/experiments). visitorId is the random cookie id of a logged-out visitor.",
    subject: "experiment",
    properties: z
      .object({
        experiment: z.string().regex(/^[a-z][a-z0-9_]*$/),
        variant: z.string().regex(/^[a-z][a-z0-9_]*$/),
        unit: z.enum(["person", "visitor"]),
        visitorId: z.string().max(64).optional(),
      })
      .strict(),
  },
} as const satisfies Record<
  string,
  { description: string; subject: string; properties: z.ZodType<Record<string, unknown>> }
>;

export type EventName = keyof typeof EVENT_CATALOG;
export type EventProperties<N extends EventName> = z.input<(typeof EVENT_CATALOG)[N]["properties"]>;

export function isCatalogued(name: string): name is EventName {
  return Object.prototype.hasOwnProperty.call(EVENT_CATALOG, name);
}
