# Protected code

- Some code can show private data, spend money or let someone in. Ryan reviews every PR that changes it, starts to use it, or takes a check out.
- A check called **Protected code** finds those PRs and says on the PR what it saw. No AI in it, only a comparison of the code before and after.
- A red one isn't a mistake. It means one more person looks before it merges.

## What's protected

The list is the last part of [`.github/CODEOWNERS`](../.github/CODEOWNERS), and that's the only place it's in. Four groups:

- **Private data:** the database, and the code that decides who sees someone's homework, AI use or profile
- **Passwords and keys:** anything that uses one, like the router, email and billing
- **Who may do what:** sign-in, roles, permissions, limits and the admin pages
- **The way we build and check:** config, workflows, scripts, the list itself and its check

## What it looks for

| It finds | For example |
| --- | --- |
| A change to a protected file | Any edit in `lib/auth/` |
| A new use of one, or a changed one | A page that starts to call `getRouter()`. A new name, a file in between or `await import()` makes no difference |
| A check that's gone, weaker or later | `requirePermission()` becomes `requireUser()`, or the `if (!session)` after `loadSession()` goes |
| A route, server action or page with data that asks nobody who they are | A new `route.ts` without `withPermission()` or `loadSession()` |
| A private table, or a change to one that's only for reading | `db.submission.findMany()`, or a role written straight into `db.user` |
| A way around the list | `process.env`, `fetch()` to another site, raw SQL, `eval`, HTML put in by hand |

These need nobody: adding a check, everything the list calls `open`, types, tests, and `fetch()` to our own routes with the
address written out.

## When your PR is red

1. Read the comment. It links each line it means.
2. Can you do without it? Often there's an open way: `listDirectory()` in place of `db.profile`, or a `select` without `email`.
3. If you need it, say why in the PR. The review is asked for by itself.
4. Another push after the approval needs another look, so finish first and then ask.

You can see it before you open the PR, once your work is committed:

```bash
node scripts/protected-code.mjs
```

## Changing the list

A protected file's exports all need Ryan until the list says otherwise. When you add one that every team should use, put its name
under the path, as `open` or `checks`. When you add a table, say which kind it is: a test fails without that. Both are part of
the review anyway.

If teams keep needing the same thing, that's a sign it should have an open function of its own, with the check inside. Bring it to the TPM sync.

## How it runs

1. **Protected code: start** runs on every PR and every review. It does nothing and has no token.
2. When it's done, GitHub starts **Protected code** from `main`. A PR can't change what runs there.
3. One job reads the PR's code as text and compares it with TypeScript. It can't write anything. A second one comments, asks for the
   review and sets the status, and never sees the code.

It only answers for PRs into `main`. A stacked PR gets its answer when its base becomes `main`. The approval has to be for the
newest commit. Ryan's own PRs pass without one, as long as nobody else pushed to the branch, and the comment is there all the same.

Didn't get an answer? **Actions → Protected code → Run workflow**, with the PR's number.

The code is in `scripts/protected-code/`, and `compare.test.mjs` has every way around it that we thought of. Found another one?
Tell Ryan first, and then add it there.

## Turn it on (Ryan)

After this is on `main`, in this order. It's all free for a public repository.

1. **An app that sets the status,** so nothing else can. In the organization's **Settings → Developer settings → GitHub Apps → New GitHub App**:
   turn the webhook off, give it **Commit statuses: Read and write** and nothing else, and install it on this repository only.
2. **Its environment.** In the repository's **Settings → Environments**, make `protected-code` and set its deployment branches to `main` only. Then add the
   app's client ID as the variable `PROTECTED_CODE_CLIENT_ID`, and a private key you make for the app as the secret `PROTECTED_CODE_APP_KEY`.
3. **One PR,** so GitHub gets to know the status. Any open one will do: run the workflow with its number.
4. **A ruleset.** In **Settings → Rules → Rulesets**, make a branch ruleset for the default branch, set it to **Active**, and turn on:
   - **Restrict deletions** and **Block force pushes**
   - **Require a pull request before merging**, with 1 approval, **Dismiss stale pull request approvals when new commits are pushed**, and
     **Require review from Code Owners**
   - **Require status checks to pass**, with **Require branches to be up to date before merging**, and three checks: **Protected code** with the app
     as its source, and with **GitHub Actions** as their source **Typecheck, lint, test, build and page-error gate** and **Migration rules**
5. **Your own PRs.** You can't approve those, and you're the only code owner. Add a team with only you in it to the ruleset's **Bypass list**, set to
   **For pull requests only**. GitHub then offers you to merge without the review. It would also let you merge with a red check, so look at them first.
6. **Settings → Actions → General → Workflow permissions:** read only, with **Allow GitHub Actions to create and approve pull requests** off.
