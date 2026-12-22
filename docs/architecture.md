# Architecture overview

The whole platform is one Worker, one database and a few boxes of storage. If you can draw that from memory, you can find your way around the code.

This page describes what's on `main`. What's still in a pull request or on a branch is [at the end](#not-on-main-yet).

## The map

```mermaid
flowchart LR
  browser["Browser"]

  subgraph cf["Cloudflare"]
    assets["Static files"]
    worker["The Worker<br/>all of our code"]
    kv[("KV<br/>rate limits")]
    r2[("R2<br/>profile pictures")]
  end

  pg[("Postgres on Neon<br/>everything else")]
  github["GitHub<br/>sign-in"]
  resend["Resend<br/>sign-in email"]

  browser --> assets
  browser --> worker
  worker --> kv
  worker --> r2
  worker --> pg
  worker --> github
  worker --> resend
```

Think of the Worker as a shared kitchen. You walk in, cook one order, clean up and leave. Somebody else may be cooking next to you the whole time. The food isn't kept there, it's in the pantry: Postgres, R2 and KV.

So you don't leave your knives on the counter. In our code that means nothing about a request goes in a variable at the top of a file, and a database client never outlives the request that opened it. Cloudflare can run several requests in the same copy of the Worker, and a connection opened for one of them may fail for another.

What's in the pantry:

- Postgres has the people, roles, profiles, sessions and invitations. The [data model overview](data-model-overview.md) is the map of it. On your computer it's a local Postgres, and `lib/db.ts` picks the right driver from the URL.
- R2 has profile pictures. They're never public files. The Worker checks who's asking first ([ADR 0006](adr/0006-avatars-served-through-the-worker.md)).
- KV counts sign-in emails, so nobody can send a thousand of them. On your computer it also holds the dev outbox, where sign-in links go in place of a real inbox.

`wrangler.jsonc` is this same picture as config. Each box the Worker reaches on Cloudflare is a binding in that file: `ASSETS`, `AUTH_KV` and `AVATARS`. Postgres, GitHub and Resend are outside Cloudflare, so they come in as secrets.

## Inside the Worker

```mermaid
flowchart TB
  request(["A request comes in"])
  proxy["proxy.ts<br/>Is there a session cookie?"]
  app["app/<br/>Pages and API routes"]
  auth["lib/auth/<br/>Who is this? What's their role?"]
  feature["lib/profiles/, lib/invitations/, lib/avatars/<br/>The rules and the queries"]
  db["lib/db.ts<br/>One database client, opened and closed"]

  request --> proxy --> app
  app --> auth --> db
  app --> feature --> db
```

Read it top to bottom and you've got the folder layout too:

- `proxy.ts` runs first for `/me`, `/admin` and `/directory`. It looks for a cookie and nothing else, so it's a doorbell and not a lock.
- `app/` has the pages and, under `app/api/`, the routes that change things. These stay thin.
- `lib/` has the thinking. Each feature has a folder with its rules as plain functions and its queries, usually in `service.ts`.
- `components/ui/` and `components/ctp/` are the design system. Build your screens out of those.
- `prisma/` has the schema and its migrations.

The real lock is in the page or the route. Pages call `requireUser` or `requireRole` from `lib/auth/session.ts`. Routes call `loadSession` and answer 401 or 403 themselves. If you add a page and forget that line, no one else will catch it for you!

## One request, start to finish

Sam is a new fellow. They've been invited, they've never signed in, and they open `/me`.

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Worker
  participant G as GitHub
  participant P as Postgres

  B->>W: Open /me
  W-->>B: No cookie, go sign in
  B->>G: Continue with GitHub
  G-->>B: Take this code back
  B->>W: Here's the code
  W->>G: Who is this?
  G-->>W: Login and verified email
  W->>P: Is there an open invitation?
  P-->>W: Yes, as a fellow
  W->>P: Save user, session and role
  W-->>B: Here's a cookie, go to /me
```

That long trip happens once. Every page after it is short:

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as Worker
  participant P as Postgres

  B->>W: Open /me, with the cookie
  W->>P: Whose session is this?
  P-->>W: Sam, a fellow
  W-->>B: Sam's page
```

Now follow it in the code. Seven stops, in order:

- `proxy.ts` sends Sam to sign in, and remembers where they were going in `?next=`.
- `app/sign-in/sign-in-options.tsx` has the button. It asks our Worker for GitHub's address first, a small hop we left out of the picture.
- `app/api/auth/[...all]/route.ts` is one line, because Better Auth owns everything under `/api/auth`.
- `lib/auth/policy.ts` decides. It's a pure function with no database in it, so you can read the whole rule in one sitting.
- `lib/auth/hooks.ts` acts on the decision. The role, the invitation and the audit rows are saved together or not at all.
- `lib/auth/session.ts` reads the session on every request after that. It's also what creates the profile, the first time Sam loads a page.
- `app/me/page.tsx` is what Sam sees.

Notice that GitHub only answers one question: who is this? What Sam can do here is our decision, and it lives in our database.

Saving works the same way in reverse. The editor sends `PUT /api/me/profile`, and the route checks that the request came from our own site, checks the session, checks the fields, and only then calls `saveProfile` in `lib/profiles/service.ts`. If Sam changed the profile in another tab, the save is refused with a 409. We'd rather ask than guess which one was meant.

## Where does my feature go?

Look at how profiles are built and do that. For a feature called `thing`:

- `app/thing/page.tsx` for the page, with its session check on the first line
- `app/api/thing/route.ts` if something gets saved
- `lib/thing/service.ts` for the queries, which take `db` as an argument and never open their own
- `lib/thing/policy.ts` for who can do what, as a plain function you can test without a database
- `prisma/schema.prisma` and a migration, if there's something new to remember

Do you need a new box on the map, like a queue or another store? Then that's a decision, and it gets an [ADR](adr/README.md). Three to read first: [0001](adr/0001-vinext-on-cloudflare-workers.md) for why it's Workers, [0003](adr/0003-neon-postgres-with-prisma.md) for why it's Postgres, and [0004](adr/0004-github-and-magic-link-sign-in.md) for why sign-in works the way it does.

## Not on main yet

As of December 22, 2026. When one of these merges, move it up into the map in the same pull request.

In open pull requests:

- [#16](https://github.com/CUNYTechPrep/ctp-platform/pull/16) sends sign-in email through Cloudflare, and Resend goes away.
- [#17](https://github.com/CUNYTechPrep/ctp-platform/pull/17) fills the dev database with fake people, and gives the Data teams views with the personal fields taken out.
- [#18](https://github.com/CUNYTechPrep/ctp-platform/pull/18) and [#19](https://github.com/CUNYTechPrep/ctp-platform/pull/19) add an events table, feature flags and experiments.
- [#20](https://github.com/CUNYTechPrep/ctp-platform/pull/20) sets up staging, production and a preview for each pull request. On `main` there's one environment, and `AUTH_KV` still has a placeholder id, so it isn't ready to deploy.
- [#21](https://github.com/CUNYTechPrep/ctp-platform/pull/21) adds two boxes, Workers AI and Vectorize.
- [#22](https://github.com/CUNYTechPrep/ctp-platform/pull/22) and [#23](https://github.com/CUNYTechPrep/ctp-platform/pull/23) add code owners, migration checks, and issue and pull request templates.
- [#24](https://github.com/CUNYTechPrep/ctp-platform/pull/24) runs homework code in the fellow's own browser, not in the Worker.

On `feature/homework-*` branches: the homework pages, the review grid, the diagram editor and the interviewer. The hints and the interviewer add one more box outside Cloudflare, the classroom router, which is how the platform talks to an AI model.

Not built anywhere: logs and traces, and anything that runs in the background. Everything in the Worker runs because a request came in.

## Your turn

`lib/db.ts` says to create at most one database client per request. Open `app/directory/page.tsx`, start from the layout that wraps it, and count how many a signed-in visit really opens. Is that a bug? What would you change?
