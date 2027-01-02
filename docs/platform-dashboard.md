# The platform dashboard

`/platform` shows what's failing, what's slow and what's being used, for the whole platform and for each feature.
It goes beside Cloudflare's own dashboard, which has each error, the logs and the servers ([observability.md](observability.md)).

- **Who sees it:** every fellow, because any of them can help with DevOps. Not one who was dropped. Also the TAs and instructors who have a section now. On staff it takes `platform.view`: Admins have it, and an Admin can add it to one person ([permissions.md](permissions.md)). `lib/platform/access.ts` decides
- **Counts only.** Never a name, an email, or what one person did. Every fellow, TA and instructor reads your cards, so this goes for them too

`/platform/flags` has the [feature flags](experiments.md#feature-flags): who gets each one, how often it was checked, and the way to change it for
fellows and for staff with `flags.manage`. `/platform/experiments` has their [A/B tests](experiments.md#ab-test-of-a-flag) and what came of them. So no file in `dashboards/` can be called `flags`.

## Add your feature

Make one file in `dashboards/`, like `dashboards/profiles.tsx`. There's no list to add it to.

```tsx
import { ABOUT_SPEEDS, defineFeature, number, speeds, sum } from "@/lib/platform/feature";

export default defineFeature({
  name: "Profiles",
  cards: [
    { title: "Profiles saved", load: async (read) => number(sum(await read.events("core.profile.updated"))) },
    {
      title: "How long profile pages take",
      about: ABOUT_SPEEDS,
      load: async (read) => speeds(await read.speeds("/people")),
    },
  ],
});
```

Your cards are on the general page, under your feature's name. Open `/platform` with `pnpm dev` to see them.

**For a page of your own,** add `view`. It's in the menu, at `/platform/<name of your file>`, and any component can be in it:

```tsx
  view: async (read) => {
    const graph = byDay(read, await read.events("core.profile."), ({ name }) => name);
    return <StackedDays {...graph} />;
  },
```

A feature can have cards, a view, or both.

### What you can read

| | Gives | From |
| --- | --- | --- |
| `read.uses("/events")` | How often each page under `/events` opened and each change was sent, by day and result | Cloudflare's counts |
| `read.speeds("/events")` | How long they took: `middle` is P50, the usual time. `slow` is P95: 19 of 20 were faster | Cloudflare's counts |
| `read.browserSpeeds("mainContent", "/events")` | The same two times, for what [the browser measured](observability.md#how-long-pages-take-in-the-browser): `firstContent`, `mainContent` or `response` | Cloudflare's counts |
| `read.problems("events.")` | How often each problem was logged with `logError()`, always the last seven days | Cloudflare's logs |
| `read.events("events.rsvp.")` | Your [product events](events.md), by day | Our database |
| `read.db` | Your own tables | Our database |
| `read.days`, `read.allDays` | The days that the page is about: 7 or 30 | |

A change is under its own address, so for those use `read.uses("/api/events")`.

### What a card can show

| | Shows |
| --- | --- |
| `number(12, "3 more than last week")` | One number, with a line under it |
| `byDay(read, rows, nameOf, names)` | A bar for each day, split by name. Give `names` in one order, so a color always means the same |
| `list(rows)` | Names with a number. `most(rows, nameOf)` adds them up, the biggest first |
| `speeds(await read.speeds("/events"))` | How long each page or change took, with P95 and P50 once over the times |

`sum`, `count` and `time` add up rows and write a number or a time.

### Links to Cloudflare

On a deployed site, a name in a list can open Cloudflare's logs. `speeds` does it already. For a list:

- `list(routes(most(uses, ({ route }) => route)))` when the names are pages or changes
- `log: { problem }` on a row, for the name of a problem

Cloudflare's address can't hold a search, so the link also copies one, like `$metadata.service = "ctp-platform" AND problem = "router.chat.no_answer"`, to paste
there. It takes a Cloudflare sign-in with access to CTP's account. The logs only have what went wrong: a slow page that worked isn't in them. Staging also
has traces, which show the slow step ([observability.md](observability.md#where-to-look)).

### Good to know

- **Count, and don't show who.** With `read.db`, use `count` or `groupBy`. A protected field needs a review ([protected-code.md](protected-code.md))
- **Load everything in `load` or `view`.** The database is closed after it, so a component in a view can't read more
- **A card that fails or takes over 12 seconds says so in its place.** The others stay, and the log has `dashboard.card.failed`
- **A feature flag that your file asks for is a locked one,** because the dashboard is protected code. Add its name to the list in the same PR ([experiments.md](experiments.md#locked-flags))
- **A new page or a new problem is counted by itself.** For something else, add a [product event](events.md)

## Sample data

On your own computer nothing is counted, so `uses`, `speeds`, `browserSpeeds` and `problems` are made up, and each card with them says **Sample data**.
They're in `lib/observability/sample.ts`. Product events and your tables are what's in your own database.

A deployed site never has sample data. Without its settings a card says it's not connected.

## Settings

| Setting | What it is |
| --- | --- |
| `CLOUDFLARE_ANALYTICS_ACCOUNT_ID` | The id of the Cloudflare account, 32 letters and digits |
| `CLOUDFLARE_ANALYTICS_TOKEN` | A Cloudflare API token with **only** `Account > Account Analytics > Read` and `Account > Workers Observability > Read`, for only that account. A secret |
| `WORKER_NAME` | In `wrangler.jsonc`. Staging reads its own numbers, and production reads its own |

Both are set for each Worker, like `pnpm exec wrangler secret put CLOUDFLARE_ANALYTICS_TOKEN --env staging`.

The token can read every log and count in the account, so it's only on the server.

Each copy of the Worker keeps Cloudflare's answer for a minute (`lib/platform/keep.ts`), so the numbers can be that old. After no answer it tries again after ten seconds. A made-up person on staging never gets an answer that was kept for someone real.
