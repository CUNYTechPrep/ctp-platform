# Experiments and feature flags

The platform data teams can run any experiment they design on the platform: A/B tests,
A/B/n tests with uneven weights, parameter tests where each variant carries
settings, holdouts, and staged ramps. Feature flags are the simpler tool: a
switch fellows and staff can turn on or off, for everyone or a share of people, without a
deploy.

| Need | Use |
| --- | --- |
| Compare two or more versions and measure which works better | An A/B test of a feature flag, on `/platform/flags` |
| The same for visitors who aren't signed in, or with settings or a holdout | An experiment in the registry |
| Turn a feature on for staff first, then 10%, then everyone | A feature flag |
| Turn something off fast if it breaks | A feature flag |

## A/B test of a flag

Any fellow can test any flag that isn't locked. Nobody has to approve it.

1. **Put the flag in `lib/experiments/flag-list.ts`, ask for the version in the code,** and ship it. The flag is still off

   ```ts
   import { flagVersion } from "@/lib/experiments/flags";

   const form = await flagVersion(db, "profile_short_form", { personId: user.id, roles: user.roles }); // "off", "on", or a version's name
   ```

   With only on and off, `isFlagEnabled` is enough. Asking counts the person in the test, so ask where they meet the feature
2. **Press Start A/B test** at the flag on `/platform/flags`. Pick up to five versions and their shares, the event it's judged by, how long, and who's in it. Say what you expect
3. **Read `/platform/experiments`.** Everyone who can open the dashboard sees it: how many people met each version, how many of them did it within 7 days, and how far that is
   from the first version. "Can't tell yet" means it could be chance: the 95% interval of the difference has 0 in it
4. **Press Stop the test,** and pick what everyone gets. Then take the other versions out of the code

- Each person keeps their version. A flag has one test at a time, and its rollout can't change while it runs
- After its end nobody new counts, and everyone keeps their version until someone stops it
- **Turn off** still works right away. It ends the test too
- People who aren't signed in get the first version and don't count
- Tests are in `flag_tests`. Who got what is in `experiment_assignments`, as `flag_` and the test's id. `analytics.flag_tests` has the tests for the platform data teams, and
  `analytics.experiment_results` has the 14 and 28 day numbers

## Running an experiment in the registry

1. **Write it up.** Add an entry to `EXPERIMENTS` in
   `lib/experiments/registry.ts`:
   - `key`: snake_case, starting with the module (`events_reminder_timing`).
   - `owner`, `hypothesis` (what you expect and why), `primaryMetric` (an
     event from `lib/events/catalog.ts`).
   - `unit`: `PERSON` (signed-in people, optionally only some `roles`) or
     `VISITOR` (logged-out visitors, by a random id your module keeps in a cookie).
   - `variants`: the first is the control and the default for everyone not in
     the experiment. Weights are relative. Put per-variant settings in `config`.
   - `holdoutPercent`: a share kept out of every variant, shown the control and
     logged as `holdout`, so you can measure the effect of the whole program.
   - `trafficPercent`: the share of the rest who enter. Start low to check for
     problems, then raise it.
   - `status`: `draft` until it is approved; `running` to start; `stopped` to end.
     `startsAt` and `endsAt` limit it to a window.
   - `salt`: change it if you restart the experiment and want a new shuffle.
2. **Get it approved.** Open a PR. The module's staff stakeholder and the
   Platform rotation review it (CODEOWNERS). Say in the PR how many units you
   expect, how long it runs, and how you will analyse it.
3. **Use it in the module:**

   ```ts
   import { getAssignment, logExposure } from "@/lib/experiments/assign";

   const assignment = await getAssignment(db, "events_reminder_timing", { personId: user.id, roles: user.roles });
   // assignment.variant: "night_before" | "morning_of" | "holdout" (holdout and not-enrolled get the control)
   // assignment.config: the variant's settings
   await logExposure(db, assignment); // when the person actually meets the experiment
   ```

4. **Analyse.** Read `analytics.experiment_results` (see below). It has the number of people, how many of them did
   each thing in the 7, 14 or 28 days after they first met the experiment, and the mean and standard deviation, which
   is what a test of two shares or two means needs. It goes by exposure, not assignment. A variant shows up once five
   people's days are over. `analytics.experiment_assignments` shows whether the split came out as planned. Results are only there for `PERSON` experiments. One with `VISITOR` needs a view with counts of its own, in the same PR.
5. **End it.** Set `status: "stopped"` (or an `endsAt`) and ship the winner
   as plain code.

### How assignment works

- Three separate SHA-256 hashes of the salt and the unit id decide, in order:
  holdout or not, inside the traffic share or not, then the variant by weight.
  The same unit always gets the same answer, with nothing stored.
- The first decision is stored in `experiment_assignments`. After that the
  stored variant wins, so changing weights mid-experiment never moves someone
  who was already assigned. Raising `trafficPercent` only adds people.
- `logExposure` writes `experiments.exposure.logged` once per unit and sets
  `firstExposedAt`. Later calls do nothing.
- Units outside the window, not eligible, or outside the traffic share get the
  control and are not stored or logged.

### Rules for experiments and A/B tests (proposed)

- Nothing that holds back something a fellow needs: deadlines, required
  notices, grades, placement or access.
- No experiments based on protected characteristics, and nothing deceptive.
- An experiment in the registry that fellows see needs the staff stakeholder's approval in the PR. An A/B test of a flag doesn't.
- Every one has an end date. Work out how many people you need before you start.

## Practice data

`pnpm db:seed` fills a practice experiment, `practice_profile_prompt`, with a
known effect: fellows on `prompt` got extra profile saves at a higher rate than
`control` and `holdout`. The seed's ordinary profile saves add noise, and there
are only about 60 fellows, so a good analysis shows a lift with a wide
interval. Try:

```sql
SET ROLE ctp_data_reader;
SELECT variant, people, people_with_event,
       round(people_with_event::numeric / people, 2) AS saved_within_14_days
  FROM analytics.experiment_results
 WHERE experiment_key = 'practice_profile_prompt'
   AND event_name = 'core.profile.updated'
   AND days = 14;
```

## Feature flags

```ts
import { isFlagEnabled } from "@/lib/experiments/flags";

if (await isFlagEnabled(db, "showcase_new_layout", { personId: user?.id, roles: user?.roles })) { ... }
```

- **Every flag is in `lib/experiments/flag-list.ts`:** its name (snake_case, the feature first) and what it turns on. `isFlagEnabled` takes no other name,
  so `pnpm typecheck` finds a typo or one that's missing.
- Whether it's on is in the `feature_flags` table, for each site:
  `enabled`, `rolloutPercent` (0 to 100, stable per person, only grows as you
  raise it), `roles` (empty means every role).
- A flag that nobody changed yet is off and has no row. The first change on `/platform/flags` makes it, so a deploy needs no extra step.
- A row for a name that isn't in the list counts as off, and stays. The page doesn't show it. An open test of one can still be stopped on `/platform/experiments`.
  A locked one is different: it goes by what staff set, and stays on the page, so they can turn it off.
- Logged-out visitors get a flag only at 100% with no role filter.
- `/platform/flags` shows every flag: who gets it, how many people that is now, how often it was checked, and the days its rollout changed.
  Everyone who can open the dashboard sees that.
- **Fellows control every flag,** not only their own team's. Know what one does before you change it. TAs and instructors only look.
- **A locked flag** is one that protected code goes by. It takes `flags.manage`, which Admins have and can add to one person. See [Locked flags](#locked-flags).
- **To add your own:** put a line in `lib/experiments/flag-list.ts`, in the PR that uses it. That file doesn't need Ryan's review. After the deploy it's on
  `/platform/flags`, off for everyone. Staging and production each have their own setting.
- **Turn off** is one press. Turning one on asks for whom, and asks again before it's for everyone. Each change is in the audit log.
- `isFlagEnabled` counts each check as on or off in Cloudflare, by the name of the flag and never for whom. `flagAppliesTo` counts nothing.
- Take the flag out of the code and the list once everyone has it. Its row stays, and does nothing.
- `pnpm db:seed` turns on two that are made up, `practice_new_welcome`, and `practice_short_profile` with a test. Nothing uses them. A flag that
  starts with `practice_` is only shown where it has a row, so not on production.
- `analytics.feature_flags` shows the platform data teams each flag's state.

### Locked flags

A flag in protected code ([protected-code.md](protected-code.md)) could turn off something that Ryan approved. So:

1. The PR that uses it there adds its name to `lib/experiments/locked-flags.ts` too. Write the name out in the call too
2. A test fails when protected code goes by a flag that isn't on that list
3. The list needs Ryan's review like the rest of the PR. Merging it locks the flag
4. **A locked flag starts off.** What it was set to before doesn't count, until someone with `flags.manage` turns it on

The page shows it as **Locked**, and the server refuses a change from anyone without the permission. The test reads all of the platform's
code, and follows what protected files import, also with `import.meta.glob`. That loads each file in `dashboards/`, so a flag that one of
those asks for has to be locked too. So that it finds every flag, these fail in any file:

- a flag asked for without its name written out, or the function passed on to other code
- a glob with a `base` or with options that aren't written out, or one that starts with something like `@/` or `**/`. Start it with `/` or `./`
- reading the table of flags instead of `isFlagEnabled`
- `import()` or `require()` without the address written out

Protected code can't go by an experiment. When an open page asks for a flag and
then calls something protected, nothing finds it, so add the name by hand.

## Code

| Path | What |
| --- | --- |
| `lib/experiments/registry.ts` | Every experiment's definition, and `problemsWith()` (tested for each entry) |
| `lib/experiments/assign.ts` | `decideVariant` (pure), `getAssignment`, `assignWith`, `logExposure` |
| `lib/experiments/flags.ts` | `flagVersion`, `isFlagEnabled`, `flagAppliesTo` (pure) |
| `lib/experiments/flag-list.ts` | Every flag, with what it turns on |
| `lib/experiments/flag-tests.ts`, `results.ts`, `compare.ts` | What a test is made of, what `/platform/experiments` shows, and how far two versions are apart |
| `lib/experiments/flag-rollout.ts`, `flag-changes.ts`, `flag-overview.ts` | What a rollout says and may be, changing one, and what `/platform/flags` shows |
| `lib/experiments/locked-flags.ts`, `lib/platform/flag-access.ts` | The flags only staff change, and who may change which |
| `scripts/protected-code/flags.mjs` | Finds the flags that protected code goes by |
| `lib/experiments/bucket.ts` | Stable hashing and weighted picks |
| `prisma/migrations/20261221200000_experiments` | `feature_flags`, `experiment_assignments` and their analytics views |
