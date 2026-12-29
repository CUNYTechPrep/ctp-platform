// A class that never was, to try the live part of the attendance page without a meeting. Its people, its meeting and its marks
// are only in the browser that has it open: nothing is read from the database, saved or sent.

import { onThisComputer } from "../auth/local-sign-in";
import type { RuntimeEnv } from "../env";
import { isSample } from "../staging/samples";

/** On someone's own computer, and on staging for a made-up person. Never on production, and not for a real person on staging. */
export const madeUpClassOn = (env: RuntimeEnv): boolean => isSample(env) || onThisComputer(env);
