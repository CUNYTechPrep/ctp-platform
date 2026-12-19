# Review notes — Opus reviewing Haiku's work

Each step: what Haiku was asked to build, what Opus found on review, what Haiku was asked to fix, and the result.
Severity: **blocker** (wrong or broken), **major** (works but violates the plan or is unsafe), **minor** (style, small gaps).

## Step 1 — Scaffold (vinext on Workers)

**Asked:** vinext App Router app at repo root, strict TS, Tailwind v4 via Vite, wrangler config with planned KV/R2 bindings, error/not-found pages with a detectable marker, scripts, README. Verify install/typecheck/lint/build and a real request against the built Worker.

**Result:** accepted without a fix round. 5 commits, all with trailers.

What Haiku did well:
- Read the vinext README instead of guessing, and used the generator with explicit non-interactive Cloudflare flags.
- Found that `vinext start` cannot run a Cloudflare-target build (`cloudflare:workers` scheme) and switched `start` to `wrangler dev` on `dist/server/wrangler.json` — the same bundle that deploys. Correct call, and reported rather than hidden.
- Caught that the generator pinned everything to `"latest"` and replaced it with real caret ranges; amended a stray `tsconfig.tsbuildinfo` out of its own commit.
- Reported versions and the deviations honestly (bindings commented out, `next.config.ts` removed, TypeScript held at 5.9).

Opus verification: re-ran `pnpm typecheck`, `pnpm lint`, `pnpm build` on a clean tree — all pass. Commit trailers present.

Notes carried forward (no fix needed now):
- *minor* — `worker-configuration.d.ts` (17k generated lines) is committed. Acceptable (keeps `tsc` working without wrangler auth), but it must be regenerated whenever bindings change.
- *minor* — KV/R2 bindings are commented out. Local dev (miniflare) accepts any id, so steps 4–5 should enable them with a local placeholder id and document the real-id swap before deploy.
- *watch* — no `next` package is installed; `next/*` types come from `vinext/types`. shadcn's framework detection may not recognise the project; step 2 brief tells Haiku to write `components.json` by hand if needed.

