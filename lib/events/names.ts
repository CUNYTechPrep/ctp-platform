// Event naming convention (docs/events.md):
//
//   <module>.<object>.<action>
//
// - module: the team module that writes it (MODULES below).
// - object: the thing it happened to, singular snake_case (profile, rsvp, match).
// - action: what happened, past tense snake_case (created, viewed, checked_in).
//
// Examples: core.profile.updated, events.rsvp.created, showcase.project.viewed,
// experiments.exposure.logged. The database enforces the same shape with a
// CHECK constraint (migration 20261221190000_events).

/** The modules from the platform plan, plus core and experiments. Add one here when a new module starts. */
export const MODULES = [
  "core",
  "admin",
  "showcase",
  "recruiters",
  "partners",
  "github",
  "events",
  "notifications",
  "matching",
  "experiments",
] as const;

export type Module = (typeof MODULES)[number];

const SEGMENT = "[a-z][a-z0-9_]*";
const NAME_PATTERN = new RegExp(`^${SEGMENT}\\.${SEGMENT}\\.${SEGMENT}$`);
const MAX_NAME_LENGTH = 80;

export type ParsedEventName = { module: Module; object: string; action: string };

/** Splits a name into its three parts, or returns null when it breaks the convention. */
export function parseEventName(name: string): ParsedEventName | null {
  if (name.length > MAX_NAME_LENGTH || !NAME_PATTERN.test(name)) return null;
  const [module, object, action] = name.split(".");
  if (!(MODULES as readonly string[]).includes(module)) return null;
  return { module: module as Module, object, action };
}

/** True when the name follows the convention and its module is known. */
export function isValidEventName(name: string): boolean {
  return parseEventName(name) !== null;
}
