<!-- Fill in each section. Delete the hints. -->

Closes #

**Before:** what a user saw or could do before this change.

**After:** what they see or can do now.

## How

<!-- A short paragraph on the approach, for the reviewer. -->

## Checklist

- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` pass
- [ ] `pnpm build` passes, including the page-error gate (or CI shows it green)
- [ ] New or changed behaviour has tests
- [ ] New or changed UI has stories, checked in light and dark, at desktop and mobile widths
- [ ] Schema change? Followed `docs/migrations.md` and added the `schema change` label
- [ ] Protected code? What `node scripts/protected-code.mjs` found is in here, with why this needs it
- [ ] New events are in `lib/events/catalog.ts`, with no personal data in properties
- [ ] Architecture or stack decision? Added an ADR in `docs/adr/`
- [ ] Docs updated where commands, setup or conventions changed
- [ ] Only fake people in screenshots, tests and examples

## Screenshots

<!-- Light and dark, for UI changes. Use the preview URL CI comments on this PR. -->
