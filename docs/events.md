# Product events

One shared `events` table records what happens in every module, so the platform data
teams' counts, the staff dashboard and the experiments framework come from the same data.

## Writing an event

```ts
import { recordEventSafely } from "@/lib/events/record";

await recordEventSafely(db, "events.rsvp.created", {
  actorId: session.user.id,          // leave out for logged-out visitors and system jobs
  subjectId: rsvp.id,                // the subject type comes from the catalog
  properties: { eventKind: "DEMO_NIGHT", guests: 1 },
});
```

- `recordEvent` throws when the name is not in the catalog or the properties
  don't match. Use it in tests and background jobs where a failure should stop
  the work.
- `recordEventSafely` never throws and returns `false` on failure. Use it in
  request handlers, where the event is a side note and must not fail the
  request. It logs only the event name.
- Pass the per-request `db` you already have (one client per request).
- Inside a `$transaction`, write `tx.event.create({ data: buildEventRow(...) })`
  so the event commits or rolls back with the change it describes (see the
  invitation grant in `lib/auth/hooks.ts`).

## Naming convention

```
<module>.<object>.<action>
```

| Part | Rule | Examples |
| --- | --- | --- |
| module | The team module that writes it. Listed in `MODULES` in `lib/events/names.ts` | `core`, `showcase`, `events`, `matching`, `experiments` |
| object | The thing it happened to, singular, snake_case | `profile`, `rsvp`, `project`, `match`, `exposure` |
| action | What happened, past tense, snake_case | `created`, `viewed`, `checked_in`, `accepted` |

Good: `core.profile.updated`, `events.rsvp.checked_in`, `showcase.project.viewed`.
Not: `profileUpdated`, `core.update_profile`, `Showcase.Project.View`.

The database enforces the shape with a CHECK constraint, and the first segment
must equal the `module` column.

## Adding an event

1. Add an entry to `EVENT_CATALOG` in `lib/events/catalog.ts`: a one-line
   description, the subject type, and a zod schema for the properties
   (`.strict()`, so nothing extra rides along).
2. Write it with `recordEvent` or `recordEventSafely` in the same PR.
3. Tests in `lib/events/record.test.ts` check every catalog name and every
   property name automatically.

Changing an event's meaning breaks the platform data teams' queries. Add a new name
instead (`showcase.project.viewed` stays; add `showcase.project.shared`).

## No personal data in properties

Properties hold ids, enums, counts and
yes/no flags only. No names, emails, logins, free text, links or anything a
person typed. `recordEvent` refuses a property whose name looks personal
(`lib/analytics/personal-fields.ts`), and the catalog schemas refuse unknown
keys. Reviewers still check the values: a field called `note` holding a
fellow's message would get past a name check.

## Events written today

| Name | Written by | Properties |
| --- | --- | --- |
| `core.user.signed_in` | `lib/auth/create-auth.ts`, after a session is created | `method` (`github`, `magic_link`), `role` |
| `core.profile.updated` | `PUT /api/me/profile` | `visibility`, `skillCount`, `hasBio`, `hasLinkedin` |
| `core.profile.viewed` | `/people/[id]`, when someone other than the owner opens it | `viewerRole` (null for logged-out visitors) |
| `core.invitation.accepted` | the sign-in grant, in the same transaction as the claim | `role` |
| `core.email.requested` | `emailPerson()` in `lib/email/person.ts`, before an email goes out. The subject is who gets it | none |
| `experiments.exposure.logged` | `logExposure()` in `lib/experiments/assign.ts`, once per unit | `experiment`, `variant`, `unit` (`person`, `visitor`), `visitorId` for visitors |

## Reading events

- Platform data teams: `analytics.event_counts` (`day`, `event_name`, `module`, `role`, `events`, `people`),
  and `analytics.experiment_results` for what came of an experiment. See [data-teams.md](data-teams.md). Both are
  counts. A new event is counted from its first row. A team that needs another count, like views for each project,
  adds a view for it in the same PR as the event.
- App code: `db.event.findMany(...)` with the indexes on `(name, occurredAt)`,
  `(module, occurredAt)`, `actorId`, `(subjectType, subjectId)` and `occurredAt`.

`pnpm db:seed` writes about 1,400 sample events over the last eight weeks for
the fake people (ids start with `seed-event-`), so there is data to query
before real traffic arrives.

## When to use Workers Analytics Engine instead

The `events` table suits events people cause by doing something (an RSVP, a
check-in, a profile save, an experiment exposure): hundreds to tens of
thousands a day, joined to people and teams. For very high volume with no
joins, every page and every change is already counted in Workers Analytics Engine, without
who did it. See [observability.md](observability.md#which-pages-and-features-get-used).
