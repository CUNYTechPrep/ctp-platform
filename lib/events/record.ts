// Writes product events to the shared events table (docs/events.md).
//
//   await recordEvent(db, "core.profile.updated", {
//     actorId: session.user.id,
//     subjectId: profile.id,
//     properties: { visibility: "PUBLIC", skillCount: 3, hasBio: true, hasLinkedin: false },
//   });
//
// recordEvent throws when the name or properties are wrong, so mistakes show up
// in tests. In a request where the event is a side note, use
// recordEventSafely: it never throws and logs only the event name on failure.

import { looksPersonal } from "../analytics/personal-fields";
import { EVENT_CATALOG, isCatalogued, type EventName, type EventProperties } from "./catalog";
import { parseEventName } from "./names";
import { logError } from "../observability/log";

/** A JSON object, the shape event properties are stored in. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/** The part of a Prisma client recordEvent needs. Works with both generated clients and with fakes in tests. */
export type EventWriter = {
  event: {
    create(args: {
      data: {
        name: string;
        module: string;
        actorId: string | null;
        subjectType: string | null;
        subjectId: string | null;
        properties: JsonObject;
        occurredAt?: Date;
      };
    }): Promise<unknown>;
  };
};

export type EventInput<N extends EventName> = {
  /** Who did it. Leave out for logged-out visitors and system jobs. */
  actorId?: string | null;
  /** Id of the subject. The subject type comes from the catalog. */
  subjectId?: string | null;
  properties: EventProperties<N>;
  /** When it happened, if not now (for example a backfill). */
  occurredAt?: Date;
};

const MAX_PROPERTIES_BYTES = 4096;

export class EventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventError";
  }
}

/** Every key at any depth of a JSON value. */
function keysOf(value: unknown, into: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) keysOf(item, into);
  } else if (value && typeof value === "object") {
    for (const [key, inner] of Object.entries(value)) {
      into.push(key);
      keysOf(inner, into);
    }
  }
  return into;
}

/** Checks a name and its properties and returns the row to insert. Pure, so it is unit tested. */
export function buildEventRow<N extends EventName>(name: N, input: EventInput<N>) {
  const parsedName = parseEventName(name);
  if (!parsedName || !isCatalogued(name)) {
    throw new EventError(`Unknown event "${name}". Add it to lib/events/catalog.ts.`);
  }
  const entry = EVENT_CATALOG[name];
  const result = entry.properties.safeParse(input.properties);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join(".") || "(root)").join(", ");
    throw new EventError(`Properties for "${name}" do not match the catalog: ${fields}.`);
  }
  // zod output of a catalog schema is plain JSON (objects of strings, numbers, booleans, null).
  const properties = result.data as JsonObject;
  const personal = keysOf(properties).filter(looksPersonal);
  if (personal.length) {
    throw new EventError(`Properties for "${name}" look personal: ${personal.join(", ")}.`);
  }
  if (new TextEncoder().encode(JSON.stringify(properties)).length > MAX_PROPERTIES_BYTES) {
    throw new EventError(`Properties for "${name}" are over ${MAX_PROPERTIES_BYTES} bytes.`);
  }
  return {
    name,
    module: parsedName.module,
    actorId: input.actorId ?? null,
    subjectType: input.subjectId ? entry.subject : null,
    subjectId: input.subjectId ?? null,
    properties,
    ...(input.occurredAt ? { occurredAt: input.occurredAt } : {}),
  };
}

/** Validates and writes one event. Throws EventError for a bad name or properties. */
export async function recordEvent<N extends EventName>(db: EventWriter, name: N, input: EventInput<N>): Promise<void> {
  await db.event.create({ data: buildEventRow(name, input) });
}

/**
 * Like recordEvent, but never throws: a failed write must not fail the
 * request that caused it. Logs only the event name, never the properties.
 */
export async function recordEventSafely<N extends EventName>(
  db: EventWriter,
  name: N,
  input: EventInput<N>,
): Promise<boolean> {
  try {
    await recordEvent(db, name, input);
    return true;
  } catch (error) {
    const event: EventName = name;
    if (error instanceof EventError) logError("events.event.refused", { event });
    else logError("events.event.not_saved", { event }, error);
    return false;
  }
}
