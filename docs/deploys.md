# Environments and deploys

| Environment | Worker | Database | Who deploys | When |
| --- | --- | --- | --- | --- |
| Local and CI | none (`wrangler dev`) | local Postgres, fake people | you | `pnpm build` and `pnpm start` |
| Preview | a preview version of the staging Worker, alias `pr-<number>` | staging | CI | every push to a PR from a branch in this repo |
| Staging | `ctp-platform-staging` | staging (Neon), fake people and whoever signs in to try it | CI | every push to `main` |
| Production | `ctp-platform` | production (Neon), real people | CI, by hand | **Actions → Deploy to production → Run workflow**, after approval |

The environments are in `wrangler.jsonc`: the top level is local and CI, and
`env.staging` and `env.production` hold each deployed Worker's name and
bindings. Bindings are not inherited, so a new binding goes in all three.
`pnpm build:staging` and `pnpm build:production` build for one
(`CLOUDFLARE_ENV=<name> vite build`).

## What CI does

`.github/workflows/ci.yml` runs `check` (typecheck, lint, tests, stories, build
and the page-error gate) on every push and PR. After it passes:

- **preview** (PRs from branches in this repo): builds for staging and runs
  `wrangler versions upload --preview-alias pr-<number>`. That adds a preview
  URL without changing what staging serves, and CI comments the URL on the PR
  (one comment, updated on each push). Skipped for forks, and for PRs that
  change `prisma/migrations`, because previews share the staging database and
  staging only gets migrations from `main`. A failed upload, or one without a
  preview URL, fails the job. The comment then still has the last preview that
  worked, and it names its commit.
- **deploy-staging** (pushes to `main`): `pnpm db:deploy`, `pnpm db:seed`
  (refuses a database that real people were in first, see
  [data-teams.md](data-teams.md#the-seed-refuses-real-people)),
  `pnpm build:staging`, then `vinext-cloudflare deploy --skip-build`.

`.github/workflows/deploy-production.yml` runs only by hand from `main`. It
checks that CI passed on that commit, runs `pnpm db:deploy` against production
(never the seed), stops if made-up people are in that database, builds
for production and deploys.

Each job skips with a notice until its secrets exist, so merging this before
the setup below leaves CI green.

## Limits of previews

- Previews run each PR's code against the staging database, so that code can read
  what's in it: the fake people, and the name, email and work of anyone who signed
  in to staging. Sign in there to test, and not with anything private.
- Sign-in on a preview URL sends you back to staging, because
  `BETTER_AUTH_URL` and the GitHub OAuth callback are the staging URL. Check
  signed-out pages on the preview, and signed-in pages on staging after merge.
- A PR that adds a migration gets no preview, and neither does one on top of it.
  Test it locally with `pnpm db:migrate`.

## One-time setup (Ryan)

Do these in order. Nothing here is in the repo.

### Neon

Each database has two addresses, and you need both: the pooled one for the Worker
(Cloudflare, step 6) and the direct one for GitHub. **Connect** in the Neon console
shows them, with **Connection pooling** on and off.
[data-model.md](data-model.md#running-against-neon) says why.

1. Production: the project's main branch. Note its two connection strings.
2. Staging: a **separate root branch or project with no production data**. Do
   not create staging as a child of the production branch: a child branch
   copies every real person into a database fellows can reach. Note its two
   connection strings.
3. Before real people are in production: how far back it can go, protection,
   snapshots and one practice run ([restore.md](restore.md#before-real-people-are-in-it)).

### Cloudflare

1. Workers Paid on the account (needed for preview URLs at this size, for
   Workers AI and Vectorize, and for magic-link email).
2. KV namespaces, then put the ids in `wrangler.jsonc` in place of the
   placeholders (`...0001` staging, `...0002` production):

   ```bash
   pnpm exec wrangler kv namespace create AUTH_KV_STAGING
   pnpm exec wrangler kv namespace create AUTH_KV_PRODUCTION
   ```

3. R2 buckets: `pnpm exec wrangler r2 bucket create ctp-avatars-staging` (and
   `ctp-avatars` if it doesn't exist yet).
4. An API token from the **Edit Cloudflare Workers** template, limited to this
   account, plus **Vectorize: Edit** and **Workers AI: Read** (see
   [ai.md](ai.md)). Note it and the account id.
5. The Vectorize indexes from [ai.md](ai.md).
6. Worker secrets for each environment (`--env staging`, then `--env production`):

   ```bash
   pnpm exec wrangler secret put DATABASE_URL --env staging            # the pooled address, with -pooler in the host
   pnpm exec wrangler secret put BETTER_AUTH_SECRET --env staging      # openssl rand -base64 48
   pnpm exec wrangler secret put BETTER_AUTH_URL --env staging         # https://ctp-platform-staging.<subdomain>.workers.dev
   pnpm exec wrangler secret put GITHUB_CLIENT_ID --env staging
   pnpm exec wrangler secret put GITHUB_CLIENT_SECRET --env staging
   pnpm exec wrangler secret put BOOTSTRAP_STAFF_GITHUB_LOGINS --env staging
   ```

   Plus the email settings and [Turnstile's keys](auth.md#cloudflare-turnstile-the-check-on-the-email-form) from `docs/auth.md`, and `HOMEWORK_IMPORT_TOKEN` in
   production only ([homework.md](homework.md)), and the three `CLASSROOM_ROUTER_`
   settings for Haiku ([ai.md](ai.md#the-classroom-router)), and the ones for
   [the router's keys](ai.md#what-claude-code-spent), and the two for [the billing report](billing.md#settings). Never set
   `DEV_OUTBOX` on a deployed Worker.

### GitHub OAuth apps

One per environment (staging and production), each with the callback URL
`<BETTER_AUTH_URL>/api/auth/callback/github`. Their ids and secrets are the
Worker secrets above.

### GitHub environments

In the repo's **Settings → Environments**:

| Environment | Secrets | Protection |
| --- | --- | --- |
| `preview` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | **Required reviewers** (you, or each sprint's TPMs) |
| `staging` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (staging, the direct address) | Deployment branches: `main` only |
| `production` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (production, the direct address) | **Required reviewers** (you); deployment branches: `main` only |
| `tpm-brief` | The TPM brief's, not a deploy ([tpm-brief.md](tpm-brief.md#turn-it-on-ryan)) | Deployment branches: `main` only |

Why reviewers on `preview`: a PR from a branch in this repo runs that PR's own
version of the workflow. Without approval, a changed workflow could print the
Cloudflare token, which can deploy any Worker on the account. With required
reviewers, a reviewer approves each preview after glancing at the PR's changes
to `.github/`. Keep secrets in environments, never at repo level.

### Search engines and AI crawlers

The platform stays out of both. CTP's main site doesn't, so nothing here is set for the whole domain.

- **Search engines:** every answer has `X-Robots-Tag: noindex, nofollow, noarchive` (`lib/robots.ts`). The page-error gate fails a page or route without it.
- **`public/robots.txt`** turns crawlers away, AI ones by name. Googlebot and Bingbot may open pages, or they would never see the `noindex`. Link previews may open `/people/` and profile pictures. There's no sitemap.
- Both count for the platform's own address only, and both only ask.

To block AI crawlers when the platform has its address, add a rule in Cloudflare. Pick the domain, then
**Security → Security rules → Create rule → Custom rules**, with the action **Block** and this expression:

```
(http.host eq "platform.example.org" and (
  http.user_agent contains "GPTBot" or http.user_agent contains "ChatGPT-User" or http.user_agent contains "OAI-SearchBot" or
  http.user_agent contains "ClaudeBot" or http.user_agent contains "Claude-User" or http.user_agent contains "Claude-SearchBot" or
  http.user_agent contains "CCBot" or http.user_agent contains "PerplexityBot" or http.user_agent contains "Perplexity-User" or
  http.user_agent contains "Bytespider" or http.user_agent contains "Amazonbot" or http.user_agent contains "meta-externalagent" or
  http.user_agent contains "DeepSeekBot" or http.user_agent contains "Diffbot" or http.user_agent contains "MistralAI-User"))
```

- Put the platform's real host name in the first line.
- Don't turn on Cloudflare's own AI crawler switch or its managed `robots.txt`. Those are for the whole domain, the main site too.

### Check it

1. Merge to `main`: **deploy-staging** runs. Open the staging URL and sign in. This
   comes first, because only a deploy turns preview URLs on. Until then every preview fails.
2. Push a branch and open a PR: CI waits for your approval on `preview`, then
   comments a `pr-<number>` URL.
3. Put your GitHub login in a section on staging
   ([homework.md](homework.md#sections-and-dates)) and open
   `/homework/week/2/coat-check` there. When you see the problem, paste this into the
   browser's console. It asks for the page 45 times at once and counts the answers
   that have the problem in them, so it should say 45:

   ```js
   (await Promise.all(Array.from({ length: 45 }, async () => { const page = await fetch(location.href); return page.ok && (await page.text()).includes("Coat check</h1>"); }))).filter(Boolean).length
   ```

4. Run **Deploy to production** from the Actions tab and approve it.
