// The browser checks (`pnpm check:runner`) open the code runner's pages on a
// computer without a database, so nobody can sign in there. This opens those two
// pages for that run.
//
// It can't be on for a deployed Worker: RUNNER_CHECKS is only set by
// scripts/runner-checks/run.mjs, the app's own address has to be this computer,
// and there can't be anything that only staging and production have.

import { stringVar, type RuntimeEnv } from "../env";

export function runnerChecksOn(env: RuntimeEnv): boolean {
  if (env.RUNNER_CHECKS !== "1" || stringVar(env, "RESEND_API_KEY") || env.AI || env.VECTORIZE) return false;
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(stringVar(env, "BETTER_AUTH_URL") ?? "").hostname);
  } catch {
    return false;
  }
}
