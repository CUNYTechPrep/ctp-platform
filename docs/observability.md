# When something breaks, and what gets used

All of it is in Cloudflare's dashboard, under **Workers & Pages**. `ctp-platform` is production and `ctp-platform-staging` is staging.

## Where to look

| Question | Where |
| --- | --- |
| Something broke. What, and since when? | The Worker → **Observability → Issues**. The same error is one issue, with a count, the version and the line in our code |
| What else went wrong around then? | The Worker → **Observability → Logs**. Filter on a field, like `problem` or `status`. Kept for seven days |
| Is it slow, or are there more errors than usual? | The Worker → **Metrics** |
| Is it slow for the people who use it? | `/platform/page-speed` ([how it's measured](#how-long-pages-take-in-the-browser)) |
| Which step of a request is slow? | The Worker → **Observability → Traces**, on staging |
| Which pages and features get used? | [The counts](#which-pages-and-features-get-used) |
| Is the database up? | `/api/health?check=db` |

For all features together, and for your own, open `/platform` ([platform-dashboard.md](platform-dashboard.md)).

On your own computer there's none of this. Errors are in the terminal, as they are.

## Logging a problem

Give it a name in `lib/problems.ts`, and log it by that name:

```ts
import { logError, rowId } from "@/lib/observability/log";

logError("router.backends.refused", { status: response.status });
logError("events.event.not_saved", { event: "core.profile.viewed" }, error);
```

Every line in the log is one object, so you can filter on each part:

| Field | Holds |
| --- | --- |
| `problem` | The name, like `router.backends.refused`: the part, the thing, and what went wrong. It never changes |
| `message` | What that name says, for people |
| `version` | The commit that was deployed |
| `error`, `code`, `cause` | The kind of error, like `TypeError`, its code, and what caused it |
| `stack` | The lines in our own bundle that it went through |
| The rest | The fields you gave |

What people type is never logged: no form, search, homework or chat.

- **A field has its own words,** or takes a number, a product event, or one of our own ids through `rowId()`. They're in `LogFields` in `lib/observability/log.ts`, and a new field is added there. Another text doesn't compile.
- **It's looked at again when it runs,** so a cast doesn't help. What doesn't fit is left out, and there's a second log: `log.private.left_out`, with where, which field, and what it looked like (`email`, `link`, `key`, `long text`, `other text` or `not a text`). It never says what it was. Look for those in **Logs** and fix the place.
- **The text of an error is left out,** because it can quote what someone typed. The line in our code says the rest.
- **An error that nothing catches,** also in a timer or halfway through an answer, is logged too, with the pattern of the page, like `/people/[id]`. You don't have to do anything for that.
- **A bare `console` line** of ours or of a library is logged as `log.console.by_itself`, without what it said.
- An error in someone's browser isn't sent anywhere.

The [Protected code](protected-code.md) check says on a PR when:

- code writes to the console by itself. In a client component, only an effect or an event may, because the rest of it runs on the server too
- a log has a protected field or a name in it, or a cast, `any` or a type guard hides what goes in
- the text of an error has a protected field in it, or any text that isn't written out in the code. Say what went wrong in fixed words, and give the other error as the `cause`

What it can't see: a private number that goes in as a number, like a score under the name `count`. Reviewers look for that.

## Which pages and features get used

`worker/index.ts` counts each page that opens and each change someone sends, in Cloudflare's Analytics Engine. A new page is counted without any code. It's kept for three months.

| Column | Holds |
| --- | --- |
| `blob1` | The pattern: `/homework/week/[week]`, or `/api/me/profile` |
| `blob2` | `page`, or `action` for a change |
| `blob3` | The method |
| `blob4` | `ok`, `sent on` (a redirect), `refused` (400 to 499) or `failed` (500 and up) |
| `double1` | Milliseconds until the answer began |

A check of a [feature flag](experiments.md#feature-flags) is counted there too, with the name of the flag in `blob1`, `flag` in `blob2`, and `on` or `off` in `blob4`.
So are the times that browsers send, [below](#how-long-pages-take-in-the-browser). So a query about pages names their kind.

It has no person, address, network, browser or place in it, so it can't say how many people did something. For that, and for what a team wants to know about its own feature, use [the events table](events.md).

The most opened pages of the last 30 days, with a token that may only read analytics:

```bash
curl "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT_ID/analytics_engine/sql" \
  -H "Authorization: Bearer $ANALYTICS_TOKEN" \
  -d "SELECT blob1 AS page, SUM(_sample_interval) AS opened FROM ctp_usage
      WHERE blob2 = 'page' AND blob4 = 'ok' AND timestamp > NOW() - INTERVAL '30' DAY
      GROUP BY page ORDER BY opened DESC LIMIT 30"
```

Staging's are in `ctp_usage_staging`.

## How long pages take in the browser

`components/ctp/page-speed.tsx` measures a page that a browser loads, and sends the times once, when someone leaves it. They're next to the other counts, with these columns:

| Column | Holds |
| --- | --- |
| `blob1` | The pattern: `/people/[id]` |
| `blob2` | `browser` |
| `blob3` | What was measured, see below |
| `double1` | Milliseconds |

| `blob3` | Is how long it took until | In other tools |
| --- | --- | --- |
| `firstContent` | the first text or picture showed | First Contentful Paint, FCP |
| `mainContent` | the biggest text or picture showed | Largest Contentful Paint, LCP |
| `response` | the screen changed after a click, a tap or a key, for about the slowest one of the visit | Interaction to Next Paint, INP |

- **Nothing in it is about a person.** The Worker tells a page its own pattern in a `Server-Timing` header, and the browser sends that back, so no address is sent. The request has no cookie, and `worker/index.ts` answers it before the app.
  Someone who isn't signed in is measured the same way. What we promise about it is in [privacy.md](privacy.md#what-developers-and-the-data-teams-see)
- **Only what fits is counted:** a pattern of ours with whole milliseconds, up to a minute. Each kind of page has a limit for a minute, `PAGE_SPEED_LIMIT` in `wrangler.jsonc`
- **Only a page that loads from the start.** When someone opens the next page with a link here, the browser doesn't measure that one, and the first one ends. A page that opened in a tab nobody looked at isn't measured either
- **Not on your own computer.** Without the header nothing is measured, and only a deployed Worker sends it
- **An older browser leaves out what it can't measure.** Safari has the last two since 26.2

Why it's like this: [the record](adr/2027-01-02-page-speed-from-the-browser.md).

## What Cloudflare doesn't keep

- **No record of each request.** It would have the whole address, the network and the browser. `invocation_logs` is off.
- **Nothing after the `?`** of an address. So what's private in an address goes there, and never in the path.
- **No traces in production.** A trace has the address, the browser and its languages, the name of the network, and the region and the city of a visit, and the GitHub login when staff look one up. Staging has them.
- A browser tells the next page only which site it came from (`Referrer-Policy`), because a header can end up in a log.
- An issue can show the path of the request that failed. A path can have an id in it, like a profile's.

## What it costs

Cloudflare counts how much is stored since December 1, 2026 ([pricing](https://developers.cloudflare.com/observability/pricing/), read on December 27, 2026). Workers Paid has 50 GB in and 10 GB-month stored included, for all Workers on the account together. More is $0.25 per GB in, and $0.10 per GB-month.

For 200 people who each send 60 requests a day, an estimate:

| | A month | Extra cost |
| --- | --- | --- |
| Logs and issues, all of them | far below 1 GB, because only problems are logged | $0 |
| Counts, all of them | 360,000 of the 10 million included | $0 |
| Traces in production at 10%, if they're ever on | about 0.5 GB | $0 |

Issues is free during its beta. Traces and Issues are both in beta, so names and prices can change.

## What Ryan does

Merging this to `main` turns it on for staging, with the next deploy. Production has it after its next deploy.

1. After the staging deploy, open the Worker → **Observability** and see that Logs, Issues and Traces are on. Then open one log and see that it's an object with `problem` in it.
2. In **Issues**, add a notification to your email for a new issue.
3. For the counts: **My Profile → API Tokens → Create Token**, with only **Account → Account Analytics → Read**, for this account. Keep it on your computer. The platform has a token of its own for `/platform` ([its settings](platform-dashboard.md#settings)).
4. Look who else is a member of the Cloudflare account. They can read all of this.

To have traces in production too, set `traces.enabled` to `true` under `env.production` in `wrangler.jsonc`, and the test next to `lib/observability/usage.ts` with it. Read [what they keep](#what-cloudflare-doesnt-keep) first.
Cloudflare has no setting that leaves a path or a browser out of a trace.
