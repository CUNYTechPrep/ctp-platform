# Observability on Cloudflare, without who opened what

- **Status:** Proposed. That there's no script in the browser is changed by [Browsers send how long a page took, by kind of page](2027-01-02-page-speed-from-the-browser.md)
- **Date:** 2026-12-27

## Context

The platform runs on Cloudflare Workers and nobody would see it break. Errors went to `console.error` and were kept nowhere. The `events` table ([2026-12-21](2026-12-21-one-shared-events-table.md)) has what people do in a few places, and says a high-volume count of every page belongs in Analytics Engine, with a decision of its own.

The repo is public, about 200 people use the platform, and some addresses hold something private, like an id or what someone searched for.

## Decision

We use what the Worker's own platform has: Workers Logs, Issues and metrics in both deployed environments, traces on staging, and Analytics Engine for counts of pages and features.

- One function of our own logs a problem (`lib/observability/log.ts`). It takes the name of a problem from one list (`lib/problems.ts`), and fields that each have their own words, a number or one of our ids. The types say so, and it's looked at again when it runs. An error is logged without its text. When something private comes through all the same, it's left out, and a log of its own says where.
- Each line is one object with the problem's name and the commit, so the data team's tracer and Cloudflare can both filter on it.
- Nothing else gets into the log. The Worker takes the place of the console, catches what a request throws, and answers with a plain 500.
- The Protected code check finds a protected field in a log or in the text of an error, a console by itself, and ways around those types.
- The Worker counts by the pattern of a page, never by its address or by person.
- Cloudflare's record of each request is off, and what comes after the `?` is left out. So what's private in an address belongs there, and not in the path.
- Traces are off in production, because they keep the address, the browser, the network and the city of a visit.

## Consequences

### Positive

- No new vendor, no script in the browser, and nothing to pay at our size.
- A new page is counted, and its errors are logged, without any code in it.

### Negative

- Traces and Issues are in beta.
- Logs are kept for seven days and counts for three months.
- An error in someone's browser isn't seen.
- Without the text of an error, finding a problem can take a look at the code first.
- The types and the check see texts. A private number under another name is for a reviewer to find.
- An issue can show the path of the request that failed, with an id in it.

### Follow-ups

- Traces in production, if Ryan wants them.

## Alternatives considered

- **Cloudflare Web Analytics.** It puts a script on every page and counts by real address, with each profile's id in it. Leaving out paths needs a paid plan of the domain.
- **More rows in the `events` table.** Each page view would be a write to Postgres, which has one connection per request to spare.
- **A logging library.** It would format and send logs, and wouldn't know what's private here.
- **Masking what looks private, and logging the rest.** A name or a sentence has no shape to go by.
- **Sentry or another service.** One more company that gets our errors, and one more account to look after.
