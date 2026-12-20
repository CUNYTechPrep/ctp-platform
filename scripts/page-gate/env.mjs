// Reads .env and .dev.vars for the gate scripts. A variable already set in the
// process environment always wins. Among the files, the first non-empty value
// wins: an empty value in .env (BETTER_AUTH_SECRET=) does not hide a non-empty
// one in .dev.vars.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { parse } from "dotenv";

export const LOCAL_ENV_FILES = [".env", ".dev.vars"];

/**
 * Fills process.env from the local env files under `root`. `env` defaults to
 * process.env (a parameter so the rule can be tested).
 */
export function loadLocalEnv(root, env = process.env) {
  const fromFile = new Set();
  for (const name of LOCAL_ENV_FILES) {
    const file = join(root, name);
    if (!existsSync(file)) continue;
    for (const [key, value] of Object.entries(parse(readFileSync(file)))) {
      if (env[key] === undefined) {
        env[key] = value;
        fromFile.add(key);
      } else if (fromFile.has(key) && env[key] === "" && value !== "") {
        env[key] = value;
      }
    }
  }
  return env;
}
