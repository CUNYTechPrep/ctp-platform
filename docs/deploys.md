# Environments and deploys

| Environment | Worker | Database | Who deploys | When |
| --- | --- | --- | --- | --- |
| Local and CI | none (`wrangler dev`) | local Postgres, fake people | you | `pnpm build` and `pnpm start` |
| Staging | `ctp-platform-staging` | staging (Neon), fake people and whoever signs in to try it | CI | every push to `main` |
| Production | `ctp-platform` | production (Neon), real people | CI, by hand | **Actions → Deploy to production → Run workflow**, after approval |

The environments are in `wrangler.jsonc`: the top level is local and CI, and
`env.staging` and `env.production` hold each deployed Worker's name and
bindings. Bindings are not inherited, so a new binding goes in all three.
`pnpm build:staging` and `pnpm build:production` build for one
(`CLOUDFLARE_ENV=<name> vite build`).

A check goes through these settings on every push, for example that no two
environments share their storage: [deployment-checks.md](deployment-checks.md).

## What CI does

`.github/workflows/ci.yml` runs [all the tests](tests.md) on every PR and on `main`. After they pass on
`main`, **deploy-staging** runs `pnpm db:deploy`, `pnpm db:seed` (refuses a
database that real people were in first, see
[data-teams.md](data-teams.md#the-seed-refuses-real-people)),
`pnpm db:samples` (a second database next to it, for whoever is a made-up person
there: [auth.md](auth.md#on-staging)), `pnpm build:staging`, then `vinext-cloudflare deploy --skip-build`.

`.github/workflows/deploy-production.yml` runs only by hand from `main`. It
checks that CI passed on that commit, runs `pnpm db:deploy` against production
(never the seed), stops if made-up people are in that database, builds
for production and deploys.

Each job skips with a notice until its secrets exist, so merging this before
the setup below leaves CI green.

## Who gets into staging

Only who's invited there, by the same rules as production ([auth.md](auth.md#policy)). Staging has its own database, so an invitation on one doesn't count on the other.

- **The first Admin** is in staging's own `BOOTSTRAP_STAFF_GITHUB_LOGINS`. They sign in with GitHub once, and then the list lets nobody in ([auth.md](auth.md#bootstrap-staff)). The made-up staff in that database don't count.
- **Everyone else:** staff add their GitHub account on staging's own `/admin/invitations`. It sends nothing by itself, so tell them, or email it from that page.
- **To take someone out**, revoke an invitation they haven't used yet, or remove their account on staging's People page.
- Once they're in with GitHub, they can also [be a made-up person](auth.md#on-staging).

## Trying a change

A PR isn't deployed. Try it on your own computer: check out its branch and run
`pnpm local` ([local.md](local.md)). Once it's merged and its checks pass on `main`, CI
puts it on staging.

- What needs Cloudflare, like Workers AI, can only be tried on staging.
- Staging holds fake people, and the name, email and work of anyone who signed in
  to try it. It also keeps traces of visits, with the browser, the network and the city
  ([observability.md](observability.md#what-cloudflare-doesnt-keep)). Sign in there to test, and not with anything private.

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

1. Workers Paid on the account (needed for Workers AI and Vectorize, and for
   magic-link email).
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

   Plus the email settings and [Turnstile's keys](auth.md#cloudflare-turnstile-the-check-on-the-email-form) from `docs/auth.md`, `GITHUB_APP_WEBHOOK_SECRET`, `GITHUB_APP_ID` and `GITHUB_APP_PRIVATE_KEY` once the [GitHub app](github-app.md#register-it) is registered, and `HOMEWORK_IMPORT_TOKEN` in
   production only ([homework.md](homework.md)), the two for [Resync](homework-repo.md#the-app-that-reads-it), and the three `CLASSROOM_ROUTER_`
   settings for Haiku ([ai.md](ai.md#the-classroom-router)), and the ones for
   [the router's keys](ai.md#what-coding-spent), and the two for [the billing report](billing.md#settings). Never set
   `DEV_OUTBOX` on a deployed Worker.

   On staging, all `CLASSROOM_ROUTER_` settings are for the test router (`ctp-sample-router`), with tokens made for it alone. Then
   [made-up people](auth.md#on-staging) can use the AI and key pages too. Until they're set, those pages say it isn't set up.

### GitHub OAuth apps

One per environment (staging and production), each with the callback URL
`<BETTER_AUTH_URL>/api/auth/callback/github`. Their ids and secrets are the
Worker secrets above.

### GitHub environments

In the repo's **Settings → Environments**:

| Environment | Secrets | Protection |
| --- | --- | --- |
| `staging` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (staging, the direct address) | Deployment branches: `main` only |
| `production` | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL` (production, the direct address) | **Required reviewers** (you); deployment branches: `main` only |
| `tpm-brief` | The TPM brief's, not a deploy ([tpm-brief.md](tpm-brief.md#turn-it-on-ryan)) | Deployment branches: `main` only |

Keep secrets in environments, never at repo level: a PR from a branch in this repo
runs that PR's own version of the workflows, so it could print any secret it can
reach. The Cloudflare token can deploy any Worker on the account.

There may still be an environment named `preview`, from when each PR had its own
deploy. Nothing uses it. Don't add secrets to it, because any PR could reach them.
Ryan can delete it: **Settings → Environments → preview**.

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

### Logs, errors and counts

What Cloudflare keeps, where to look and your steps: [observability.md](observability.md).

### Check it

1. Merge to `main`: **deploy-staging** runs. Open the staging URL and sign in.
2. Put your GitHub login in a section on staging
   ([homework.md](homework.md#sections-and-dates)) and open
   `/homework/week/2/coat-check` there. When you see the problem, paste this into the
   browser's console. It asks for the page 45 times at once and counts the answers
   that have the problem in them, so it should say 45:

   ```js
   (await Promise.all(Array.from({ length: 45 }, async () => { const page = await fetch(location.href); return page.ok && (await page.text()).includes("Coat check</h1>"); }))).filter(Boolean).length
   ```

3. Run **Deploy to production** from the Actions tab and approve it.
