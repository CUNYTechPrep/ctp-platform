// The .env and .dev.vars files of a fresh clone, filled in so far that the
// platform runs. A value that's already there is never changed.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "dotenv";

import { practiceSettings } from "./practice.mjs";

export const APP_PORT = 8787;
export const DATABASE_PORT = 15432;
/** Not a secret. The database only listens on this computer, and holds made-up people. */
export const DATABASE_URL = `postgresql://ctp:ctp@127.0.0.1:${DATABASE_PORT}/ctp_dev`;

/** Fills in the names that are missing or empty, and leaves everything else as it was. */
export function fillEnv(text, wanted) {
  const now = parse(text);
  let filled = text;
  for (const [name, value] of Object.entries(wanted)) {
    if (now[name]) continue;
    const empty = new RegExp(`^${name}=[^\\S\\r\\n]*$`, "m");
    if (empty.test(filled)) filled = filled.replace(empty, () => `${name}=${value}`);
    else filled += `${filled === "" || filled.endsWith("\n") ? "" : "\n"}${name}=${value}\n`;
  }
  return filled;
}

/** Where the app is opened. In a GitHub Codespace, that's the address GitHub gives the port. */
export function publicOrigin(env = process.env) {
  if (env.CODESPACES !== "true" || !env.CODESPACE_NAME) return `http://localhost:${APP_PORT}`;
  return `https://${env.CODESPACE_NAME}-${APP_PORT}.${env.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN || "app.github.dev"}`;
}

/** Model names that make the practice router answer badly (scripts/homework/stand-in-router.mjs). */
const TROUBLE = ["busy", "broken", "rude", "slow"];
/**
 * The practice router, unless a file or the environment says anything else about a router. Real settings are never
 * mixed with it, so no real token goes to it, and nothing you try there reaches a real one.
 */
function practice(values, env) {
  const [set, model] = [Object.keys(values).filter((name) => name.startsWith("CLASSROOM_ROUTER_") && values[name]), values.CLASSROOM_ROUTER_MODEL];
  if (env.CLASSROOM_ROUTER_KEY || set.some((name) => name !== "CLASSROOM_ROUTER_MODEL") || (model && !TROUBLE.includes(model))) return null;
  return practiceSettings(undefined, model || undefined);
}

const ROUTER = ["CLASSROOM_ROUTER_URL", "CLASSROOM_ROUTER_KEY", "CLASSROOM_ROUTER_MODEL"];

/** Writes what's missing, and gives back the values the Worker should use. */
export function prepareEnv(root, env = process.env) {
  const read = (name) => (existsSync(join(root, name)) ? readFileSync(join(root, name), "utf8") : null);
  const save = (name, before, after) => after !== before && writeFileSync(join(root, name), after, { mode: 0o600 });

  const dotEnv = read(".env");
  save(".env", dotEnv, fillEnv(dotEnv ?? readFileSync(join(root, ".env.example"), "utf8"), { DATABASE_URL }));

  // The example names a Postgres you installed yourself. A new file gets the one that comes with the platform.
  const devVars = read(".dev.vars");
  const start = devVars ?? readFileSync(join(root, ".dev.vars.example"), "utf8").replace(/^DATABASE_URL=.*$/m, "DATABASE_URL=");
  const filled = fillEnv(start, { DATABASE_URL, BETTER_AUTH_SECRET: randomBytes(48).toString("base64url"), BETTER_AUTH_URL: `http://localhost:${APP_PORT}` });
  save(".dev.vars", devVars, filled);

  const values = parse(filled);
  // All three from the place that has the key, so a key never goes to another provider's address.
  // A Codespace has its secrets in the environment.
  const router = !values.CLASSROOM_ROUTER_KEY && env.CLASSROOM_ROUTER_KEY ? env : values;
  return {
    BETTER_AUTH_SECRET: values.BETTER_AUTH_SECRET,
    // For this run only, whatever the files say.
    DATABASE_URL,
    BETTER_AUTH_URL: publicOrigin(env),
    LOCAL_SIGN_IN: "1",
    // No mail, and no page that shows sign-in links to whoever opens it.
    RESEND_API_KEY: "",
    DEV_OUTBOX: "",
    ...(practice(values, env) ?? Object.fromEntries(ROUTER.map((name) => [name, router[name] ?? ""]))),
  };
}
