# Experiments and feature flags

The platform data teams can run any experiment they design on the platform: A/B tests,
A/B/n tests with uneven weights, parameter tests where each variant carries
settings, holdouts, and staged ramps. Feature flags are the simpler tool: a
switch fellows and staff can turn on or off, for everyone or a share of people, without a
deploy.

| Need | Use |
| --- | --- |
| Compare two or more versions and measure which works better | An experiment |
| Turn a feature on for staff first, then 10%, then everyone | A feature flag |
| Turn something off fast if it breaks | A feature flag |

## Running an experiment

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

### Rules for experiments (proposed)

- Nothing that holds back something a fellow needs: deadlines, required
  notices, grades, placement or access.
- No experiments based on protected characteristics, and nothing deceptive.
- Fellow-facing experiments need the staff stakeholder's approval in the PR.
- Every experiment has an end date and a stated sample size.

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

- Flags live in the `feature_flags` table: `key` (snake_case), `description`,
  `enabled`, `rolloutPercent` (0 to 100, stable per person, only grows as you
  raise it), `roles` (empty means every role).
- A flag that doesn't exist is off, so code can ship before the flag row.
- Logged-out visitors get a flag only at 100% with no role filter.
- `/platform/flags` shows every flag: who gets it, how many people that is now, how often it was checked, and the days its rollout changed.
  Everyone who can open the dashboard sees that.
- **Fellows control every flag,** not only their own team's. Know what one does before you change it. TAs and instructors only look.
- **A locked flag** is one that protected code goes by. It takes `flags.manage`, which Admins have and can add to one person. See [Locked flags](#locked-flags).
- **To add your own:** use it in the code, and press **Add a flag** with the same name, on staging and
  later on production. It starts off. Each site has its own flags.
- **Turn off** is one press. Turning one on asks for whom, and asks again before it's for everyone. Each change is in the audit log.
- `isFlagEnabled` counts each check as on or off in Cloudflare, by the name of the flag and never for whom. `flagAppliesTo` counts nothing.
- Take the flag out of the code once everyone has it. Its row stays, and does nothing.
- `pnpm db:seed` adds one that's made up, `practice_new_welcome`. Nothing uses it.
- `analytics.feature_flags` shows the platform data teams each flag's state.

### Locked flags

A flag in protected code ([protected-code.md](protected-code.md)) could turn off something that Ryan approved. So:

1. The PR that uses it there adds its name to `lib/experiments/locked-flags.ts`. Write the name out in the call too
2. A test fails when protected code goes by a flag that isn't on that list
3. The list needs Ryan's review like the rest of the PR. Merging it locks the flag
4. **A locked flag starts off.** What it was set to before doesn't count, until someone with `flags.manage` turns it on

The page shows it as **Locked**, and the server refuses a change from anyone without the permission. The test reads all of the platform's
code, and follows what protected files import. So that it finds every flag, these fail in any file:

- a flag asked for without its name written out, or the function passed on to other code
- reading the table of flags instead of `isFlagEnabled`
- `import()` or `require()` without the address written out

Protected code can't go by an experiment. When an open page asks for a flag and
then calls something protected, nothing finds it, so add the name by hand.

## Code

| Path | What |
| --- | --- |
| `lib/experiments/registry.ts` | Every experiment's definition, and `problemsWith()` (tested for each entry) |
| `lib/experiments/assign.ts` | `decideVariant` (pure), `getAssignment`, `assignWith`, `logExposure` |
| `lib/experiments/flags.ts` | `isFlagEnabled`, `flagAppliesTo` (pure) |
| `lib/experiments/flag-rollout.ts`, `flag-changes.ts`, `flag-overview.ts` | What a rollout says and may be, changing one, and what `/platform/flags` shows |
| `lib/experiments/locked-flags.ts`, `lib/platform/flag-access.ts` | The flags only staff change, and who may change which |
| `scripts/protected-code/flags.mjs` | Finds the flags that protected code goes by |
| `lib/experiments/bucket.ts` | Stable hashing and weighted picks |
| `prisma/migrations/20261221200000_experiments` | `feature_flags`, `experiment_assignments` and their analytics views |
