# The billing report

`/admin/tokens/billing` has two sums for one calendar month in UTC, side by side, and a line for each model backend. They come from
different places, and the page always says which is which. Why: [the record](adr/2026-12-27-billing-report-from-two-sources.md).

| On the page | Where it's from |
| --- | --- |
| **Billed by Cloudflare** | Cloudflare's [billable usage](https://developers.cloudflare.com/api/billing/usage/methods/get-v1/), by product, for the whole account. `lib/billing/cloudflare.ts` |
| **Anthropic, from each call** | The classroom router's estimate for each call: the tokens that came back with it, at list prices. By account and model. `lib/billing/router.ts` |
| **Each model backend** | The same answer of the router, added up for every backend: each Anthropic account, Workers AI and ElevenLabs. `lib/billing/router.ts` |

- **Who sees it:** `billing.view`. Admins have it, and an Admin can add it to one person ([permissions.md](permissions.md))
- **Only whole accounts.** Never by key, person or fellow
- **This month** is from the 1st until today. The page has the days that Cloudflare's charges are really about, because Cloudflare's invoices
  can start on another day than the 1st
- **No answer isn't $0.** A source that isn't connected or didn't answer says so, and then there's no total
- **An account that an EPL partner pays for** has its own table, and isn't in the total
- **Workers AI** is on Cloudflare's bill too, so the total has it only from there
- **ElevenLabs** counts in credits, and is in no dollar amount
- **A month from before the router kept its numbers** says "Not known", and has no total
- **A call without its tokens** isn't $0 either. The router then counts a careful guess, up to the most the call could cost, and doesn't say how many of those there are
- **Not in it:** maybe Cloudflare plans with a fixed price. Cloudflare says its numbers are about what's billed by use

## Settings

| Setting | What it is |
| --- | --- |
| `CLOUDFLARE_BILLING_ACCOUNT_ID` | The id of the Cloudflare account, 32 letters and digits |
| `CLOUDFLARE_BILLING_TOKEN` | A Cloudflare API token with **only** `Account > Billing > Read`, for only that account. A secret |

Make the token in Cloudflare, under **My Profile > API Tokens > Create Token > Create Custom Token**. Then set both:

```bash
pnpm exec wrangler secret put CLOUDFLARE_BILLING_ACCOUNT_ID --env production
pnpm exec wrangler secret put CLOUDFLARE_BILLING_TOKEN --env production
```

On your own computer they go in `.dev.vars`. Don't use a token that can do more, like the one for deploys.

The Anthropic part needs `CLASSROOM_ROUTER_USAGE_URL` and `CLASSROOM_ROUTER_USAGE_TOKEN`, like the other pages about tokens
([ai.md](ai.md#what-claude-code-spent)). No Anthropic key is needed here, and there shouldn't be one.
