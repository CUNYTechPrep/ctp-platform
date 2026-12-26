import { readRuntimeEnv } from "@/lib/env";

import { readTurnstile } from "./config";
import { localSignInOn } from "./local-sign-in";
import { SAMPLE_PEOPLE } from "./sample-people";

/** What the sign-in choices need from the server, on /sign-in and on the home page. */
export async function signInOptions() {
  const env = await readRuntimeEnv();
  return { samples: localSignInOn(env) ? SAMPLE_PEOPLE : undefined, turnstileSiteKey: readTurnstile(env)?.siteKey };
}

/** Whether the platform runs on someone's own computer. Staging counts as live. */
export async function runsLocally(): Promise<boolean> {
  return localSignInOn(await readRuntimeEnv());
}
