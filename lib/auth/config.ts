// Reads and validates the auth configuration. Pure: it takes an env record,
// so tests can pass a fake one. Errors name the variable, never its value.

import { parseLoginList } from "./policy";
import { isEmailBinding, parseSender, type EmailBinding, type MailFrom } from "../email";
import { stringVar, type RuntimeEnv } from "../env";

export type MailerConfig =
  | { kind: "cloudflare"; binding: EmailBinding; from: MailFrom }
  | { kind: "dev-outbox" }
  | { kind: "none" };

export type TurnstileConfig = { siteKey: string; secretKey: string };

/** Null until both keys are set, so they can be set one after the other. The site key is public. */
export function readTurnstile(env: RuntimeEnv): TurnstileConfig | null {
  const siteKey = stringVar(env, "TURNSTILE_SITE_KEY");
  const secretKey = stringVar(env, "TURNSTILE_SECRET_KEY");
  return siteKey && secretKey ? { siteKey, secretKey } : null;
}

export type AuthConfig = {
  /** Signs cookies and tokens. At least 32 characters. */
  secret: string;
  /** Public origin of the app, for example https://ctp.example.org (no path). */
  baseURL: string;
  /** Null when GitHub is not configured. GitHub sign-in is then refused. */
  github: { clientId: string; clientSecret: string } | null;
  bootstrapStaffLogins: readonly string[];
  /** Cloudflare Turnstile on the email form. Without it, or when null, the form works with no check. */
  turnstile?: TurnstileConfig | null;
  mailer: MailerConfig;
  /** True only when DEV_OUTBOX=1. Enables the dev outbox route and dev mailer. */
  devOutbox: boolean;
};

const MIN_SECRET_LENGTH = 32;

export function readAuthConfig(env: RuntimeEnv): AuthConfig {
  const secret = stringVar(env, "BETTER_AUTH_SECRET");
  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not set. Add it to .dev.vars (local) or as a Worker secret (production). Generate one with: openssl rand -base64 48",
    );
  }
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`BETTER_AUTH_SECRET must be at least ${MIN_SECRET_LENGTH} characters`);
  }

  const rawBaseURL = stringVar(env, "BETTER_AUTH_URL");
  if (!rawBaseURL) {
    throw new Error("BETTER_AUTH_URL is not set. Set it to the public origin of the app, for example http://localhost:8787 locally.");
  }
  let baseURL: string;
  try {
    const url = new URL(rawBaseURL);
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("scheme");
    baseURL = url.origin;
  } catch {
    throw new Error("BETTER_AUTH_URL must be an http or https origin, without a path");
  }

  const clientId = stringVar(env, "GITHUB_CLIENT_ID");
  const clientSecret = stringVar(env, "GITHUB_CLIENT_SECRET");
  const github = clientId && clientSecret ? { clientId, clientSecret } : null;

  const devOutbox = env.DEV_OUTBOX === "1";
  const rawFrom = stringVar(env, "EMAIL_FROM");
  let mailer: MailerConfig;
  if (rawFrom) {
    // wrangler dev binds a simulated EMAIL locally, so the binding cannot tell
    // production from development. EMAIL_FROM can: it is only set for real sending.
    if (devOutbox) {
      // A dev outbox would expose sign-in tokens on a production deployment.
      throw new Error("DEV_OUTBOX must not be set when EMAIL_FROM is set. Remove DEV_OUTBOX for production.");
    }
    const from = parseSender(rawFrom);
    if (!from) {
      throw new Error("EMAIL_FROM must be an address (no-reply@example.org) or a name and address (CUNY Tech Prep <no-reply@example.org>).");
    }
    const binding = env.EMAIL;
    if (!isEmailBinding(binding)) {
      throw new Error("EMAIL_FROM is set but the EMAIL send_email binding is missing. Add it to wrangler.jsonc (see docs/auth.md).");
    }
    mailer = { kind: "cloudflare", binding, from };
  } else if (devOutbox) {
    mailer = { kind: "dev-outbox" };
  } else {
    mailer = { kind: "none" };
  }

  return {
    secret,
    baseURL,
    github,
    bootstrapStaffLogins: parseLoginList(stringVar(env, "BOOTSTRAP_STAFF_GITHUB_LOGINS")),
    turnstile: readTurnstile(env),
    mailer,
    devOutbox,
  };
}
