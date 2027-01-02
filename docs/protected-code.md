# Protected code

- Some code can show private data, spend money or let someone in. Ryan reviews every PR that changes it, starts to use it, or takes a check out.
- A check called **Protected code** finds those PRs and says on the PR what it saw. No AI in it, only a comparison of the code before and after.
- It also puts the label `shared code` on each PR that changes a file with an owner, for the Platform badge ([github-app.md](github-app.md#role-badges)). The label blocks nothing.
- A red one isn't a mistake. It means one more person looks before it merges.

## What's protected

Two lists, and each thing is in one of them. Code is in the last part of [`.github/CODEOWNERS`](../.github/CODEOWNERS), and tables and
fields have a mark in [`prisma/schema.prisma`](../prisma/schema.prisma). Four groups:

- **Private data:** the database, and the code that decides who sees someone's homework, AI use or profile
- **Passwords and keys:** anything that uses one, like the router, email, Slack and billing
- **Who may do what:** sign-in, roles, permissions, limits and the admin pages
- **The way we build and check:** config, workflows, scripts, the deployment rules, the lists themselves and their check

**Every change to the database's schema needs Ryan.** No exceptions: `schema.prisma`, each migration, and SQL that changes it from
anywhere else.

## What it looks for

| It finds | For example |
| --- | --- |
| A change to a protected file | Any edit in `lib/auth/` |
| A new use of one, or a changed one | A page that starts to call `getRouter()`. A new name, a file in between or `await import()` makes no difference |
| A check that's gone, weaker or later | `requirePermission()` becomes `requireUser()`, or the `if (!session)` after `loadSession()` goes |
| A route, server action or page with data that asks nobody who they are | A new `route.ts` without `withPermission()` or `loadSession()` |
| A function around protected code, and each new call of it | `askForIdea()` that calls `getRouter()`. See [Wrappers](#wrappers) |
| A protected table or field, also in a filter | `db.submission.findMany()`, `select: { email: true }`, `where: { email }`, or a role written straight into `db.user` |
| A mark in the schema that goes, or gets weaker | `@protected` becomes `@protected write` |
| A log that could get private data | `logError()` with a protected field, a name or a cast in it, a `console` line by itself, or an error with someone's text in it. See [observability.md](observability.md#logging-a-problem) |
| A way around the list | `process.env`, `fetch()` to another site, raw SQL, a database client of your own, `eval`, HTML put in by hand |

These need nobody: adding a check, everything the list calls `open`, types, tests, and `fetch()` to our own routes with the
address written out.

**Feature flags:** fellows control every flag, except the ones in `lib/experiments/locked-flags.ts`. A flag that a protected file goes by has to be on that list, or
`pnpm test` fails. See [experiments.md](experiments.md#locked-flags).

## Wrappers

A function that calls the router can do what the router can. So for the router, email, Slack, billing, settings and roles, the protection
goes along: every function that reaches one is protected too, and so is a function around that one.

- **The PR that adds one** names it in the comment. Later, each new call of it needs a review, and so does a change to what it does.
- **It's safe for everyone?** It asks who's there, and limits what they can do? Then put its file in the protected part of `CODEOWNERS`, with
  its name after `open:`, in that same PR. From then on anyone may call it, and a change to its file needs Ryan.
- **Reading data doesn't count here.** A function that reads a table is looked at once, when it's written.

Email works like that. Every team sends with `emailPerson()` in `lib/email/` ([email.md](email.md)). It isn't on the list as open yet, so each
new kind of email needs Ryan. Slack works the same way, with `postToSlack()` in `lib/slack/` ([slack.md](slack.md)).

## Marks in the schema

A mark goes on a line of its own, above the table or field:

```prisma
/// @open: every team can work with these
model Rsvp {
  id       String  @id
  answer   String
  /// @protected
  phone    String?
  /// @protected write
  approved Boolean @default(false)
}
```

| Mark | What needs Ryan |
| --- | --- |
| `/// @protected` | To read it, change it, or filter, sort or group by it. You can find out an email with a filter alone |
| `/// @protected write` | To change it. Anyone may read it |
| `/// @protected write spreads` | The same, and each function that changes it is a [wrapper](#wrappers). For roles |
| `/// @open: why` | Nothing. Say why it's fine |

Each table needs one, and a table without a mark counts as `@protected`. A field needs one when it's more private than its table. So when you add or
change a table or a field, go over this list:

- **`@protected`**
  - How to reach someone: email, phone, address, birthday
  - Secrets: keys, tokens, codes, and hashes of them
  - Something private that a person wrote: answers, chats, reasons for an excuse, staff notes
  - One person's work or cost: feedback, levels, AI use, spending
- **`@protected write`**
  - What decides who may do or see something: roles, teams, sections, limits, publish dates
- **Not sure?** Mark it, and say so in the PR

A test fails for a table with no mark, and for a field with a name like `email`, `token`, `reason` or `note` that isn't `@protected`. If that one is
fine for everyone, `/// @open: why` above it says so. Marks are only comments, so they never make a migration.

### Queries leave them out

A field with `/// @protected` of its own never comes back from a query, unless the query names it. That's also so through another table, in a
transaction, and for what `create` and `update` give back.

```ts
await db.user.findMany(); // no emails
await db.user.findMany({ select: { name: true, email: true } }); // needs Ryan
await db.user.findMany({ omit: { email: false } }); // everything, and needs Ryan
```

- **So you only need a review when you ask for one.** The types leave them out too, so code that needs an email doesn't build until it says so.
- **In `omit`, only `true` leaves a field out.** With `undefined`, Prisma gives it back, so the check counts that as asking.
- **Write out what a query asks for,** right there or in a `const` that nothing changes. When the check can't see it, it asks for a review:

  ```ts
  const NAMES = { id: true, name: true } satisfies Prisma.UserSelect;
  await db.user.findMany({ select: NAMES }); // fine
  await db.user.findMany(args); // needs Ryan when args comes from somewhere else
  await db.user.findMany({ where: { AND: [{ name }, more] } }); // the same for a part of a filter
  ```

  A list that something adds to later, like with `push`, counts as one that changes.
- **Wait for a row before you give it another type.** After `await` it's only data. Before that, it can still go on to other tables, so
  `const row: any = db.user.findUnique(...)` needs Ryan.
- **Keep the type of the database.** Leave it out, like in `withDb((db) => ...)`, or write `Db`. Taking it apart is fine too, like `const { db } = read`. With `any`, or a type that can have any table in it,
  the check can't see what you read, and it needs Ryan. The same goes for `read` in a file in `dashboards/`.
- **Raw SQL knows nothing about it.** Every new or changed raw query needs Ryan.
- **A table that's `@protected` as a whole** is as before: each new use needs Ryan.
- **There's no list to keep.** `pnpm db:generate` takes it from the marks (`scripts/protected-fields.mjs`). `lib/db.ts` has the app's client, and
  `lib/db-node.ts` the one for scripts, the seed and tests. Don't make another one.
- **In a transaction,** the type is `Tx` from `lib/db.ts`, and not `Prisma.TransactionClient`, which still has every field.

## When your PR is red

1. Read the comment. It links each line it means.
2. Can you do without it? Often there's an open way: `listDirectory()` in place of `db.profile`, or a query that doesn't ask for `email`.
3. If you need it, say why in the PR. The review is asked for by itself.
4. Another push after the approval needs another look, so finish first and then ask.

You can see it before you open the PR, once your work is committed:

```bash
node scripts/protected-code.mjs
```

## Changing the list

A protected file's exports all need Ryan until the list says otherwise. When you add one that every team should use, put its name
under the path, as `open` or `checks`. It's part of the review anyway.

If teams keep needing the same thing, that's a sign it should have an open function of its own, with the check inside. Bring it to the TPM sync.

## How it runs

1. **Protected code: start** runs on every PR and every review. It does nothing and has no token.
2. When it's done, GitHub starts **Protected code** from `main`. A PR can't change what runs there.
3. One job reads the PR's code as text and compares it with TypeScript. It can't write anything. A second one comments, asks for the
   review and sets the status, and never sees the code.

It only answers for PRs into `main`. A stacked PR gets its answer when its base becomes `main`. The approval has to be for the
newest commit, and from after the last time the PR's base changed. Ryan's own PRs pass without one, as long as nobody else pushed to the
branch and Ryan was the last to change the base, if it changed. The comment is there all the same.

Didn't get an answer? **Actions → Protected code → Run workflow**, with the PR's number.

The code is in `scripts/protected-code/`, and `compare.test.mjs` has every way around it that we thought of. Found another one?
Tell Ryan first, and then add it there.

What it can't see: a value that's only known when the code runs, and a table whose type gets lost on the way, like in `Object.entries(db)`. A page
that calls one of our own routes isn't a new use either, because the route asks who's there.

## Turn it on (Ryan)

In this order, because `main` has to be closed before the app's key is there. It's all free for a public repository.

1. **Workflows only read.** In the repository's **Settings → Actions → General**, set **Workflow permissions** to read only, and turn
   **Allow GitHub Actions to create and approve pull requests** off. Our workflows ask for what they need by themselves.
2. **A ruleset, with you in its bypass list.** In **Settings → Rules → Rulesets**, make a branch ruleset for the default branch and set it to **Active**.
   Before you save it, turn on:
   - **Restrict deletions** and **Block force pushes**
   - **Require a pull request before merging**, with 1 approval, **Dismiss stale pull request approvals when new commits are pushed**, and
     **Require review from Code Owners**
   - **Require status checks to pass**, with **Require branches to be up to date before merging**, and two checks with **GitHub Actions** as their
     source: **Typecheck, lint, test, build and page-error gate** and **Migration rules**. Protected code comes last, in step 6
   - Yourself in the **Bypass list**, set to **For pull requests only**. You can't approve your own PRs, and you're the only code owner. GitHub then
     offers you to merge without the review. It would also let you merge with a red check, so look at them first
3. **An app that sets the status,** so nothing else can. In the organization's **Settings → Developer settings → GitHub Apps → New GitHub App**:
   turn the webhook off, give it **Commit statuses: Read and write** and nothing else, and install it on this repository only.
4. **Its environment.** In the repository's **Settings → Environments**, open `protected-code`, or make it if it isn't there yet.
   - Set its **Deployment branches** to `main` only
   - Try that: **Actions → Protected code → Run workflow**, from another branch that has it and with the number of any open PR. **Answer on the
     pull request** has to be refused. If it runs, stop here
   - Then add both of these **in the environment**, never in the repository's own secrets: the app's client ID as the variable
     `PROTECTED_CODE_CLIENT_ID`, and a private key you make for the app as the secret `PROTECTED_CODE_APP_KEY`. Delete the downloaded file after that
5. **A first run.** Run the workflow from `main`, with the number of an open PR of your own into `main`. Its **Protected code** status has to be
   there, green, and from the app. GitHub only offers a check for a ruleset when it passed in the last seven days.
6. **The check itself.** Add **Protected code** to the ruleset's status checks, with the app as its source.
