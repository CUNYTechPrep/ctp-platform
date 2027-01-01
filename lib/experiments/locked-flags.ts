// The feature flags that turn protected code on or off. Fellows control every other flag at /platform/flags, and these only
// change through staff with `flags.manage`. Adding one here is part of the PR that puts it into protected code: a test fails without
// it (scripts/protected-code/flags.test.mjs), and approving that PR locks the flag. docs/experiments.md

export const LOCKED_FLAGS: readonly string[] = ["brainstorm", "pick_work", "take_from_team"];
Object.freeze(LOCKED_FLAGS);
