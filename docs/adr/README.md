# Architecture decision records

This folder holds the architecture and stack decisions for the CTP Engineering
Platform. Each record says what was decided, why, what it costs, and what was
considered and rejected. A record describes one decision.

## When to write one

Write a record for any decision that is hard to reverse or that other code will
depend on, for example:

- a new service or Cloudflare binding (KV, R2, D1, Durable Objects, Queues)
- a new framework, library or ORM, or a change to one of the stack choices
- a data-model pattern (how tables relate, ids, soft deletes, audit rows)
- an auth or access rule (who may sign in how, how roles are granted)
- a convention that every feature must follow

Small choices (a helper name, a component's props, a single library call) do not
need a record. `CLAUDE.md` says the same: an architecture or stack decision adds
a record here.

## File names and headings

Records are not numbered, and there is no list of them to keep up to date. The
folder is the index: file names start with the date, so a directory listing
shows the records in date order.

- **File name:** `YYYY-MM-DD-kebab-title.md`.
  - The date is the record's own **Date** line: the day the decision was
    written down, in UTC. It does not change later, even when the status does.
  - The kebab title is a short form of the heading: lower case, words joined
    with `-`, at most about six words, no articles or punctuation. It names the
    decision, not the topic: `2026-12-19-neon-postgres-with-prisma.md`, not
    `2026-12-19-database.md`.
  - Two records on the same day need different kebab titles. Nothing else
    orders records within a day.
- **Heading:** the first line is `# ` and the full title, with no number or
  date: `# Postgres on Neon with Prisma as the ORM`.
- **Links between records:** a relative link to the file name, with the other
  record's heading as the link text:
  `[Postgres on Neon with Prisma as the ORM](2026-12-19-neon-postgres-with-prisma.md)`.
  From outside this folder, use the path from that file, such as
  `adr/2026-12-19-neon-postgres-with-prisma.md` from `docs/`.
- Start from [`template.md`](template.md).

Adding a record touches only the new file. Don't add it to this README.

## Statuses

| Status | Meaning |
| --- | --- |
| Proposed | Written and under review. Not yet in force. |
| Accepted | In force. The repo follows it. |
| `Superseded by [title](file.md)` | Replaced by a later record. Keep the file and link to the replacement. |
| Deprecated | No longer applies, and nothing replaces it. Say why in the file. |

Accepted records are not edited to change the decision. To change a decision:

1. Write a new record that supersedes the old one, and link to the old one from
   its Context.
2. Update the old record's status line to link to the new record.

Typos and broken links can be fixed in place.

To see every record's status, run `grep -H "^- \*\*Status" docs/adr/2*.md`.
