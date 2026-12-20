// Reads and validates the auth configuration. Pure: it takes an env record,
// so tests can pass a fake one. Errors name the variable, never its value.

import { parseLoginList } from "./policy";
import { stringVar, type RuntimeEnv } from "../env";

export type MailerConfig =
  | { kind: "resend"; apiKey: string; from: string }
  | { kind: "dev-outbox" }
  | { kind: "none" };

export type AuthConfig = {
  /** Signs cookies and tokens. At least 32 characters. */
  secret: string;
  /** Public origin of the app, for example https://ctp.example.org (no path). */
  baseURL: string;
  /** Null when GitHub is not configured. GitHub sign-in is then refused. */
  github: { clientId: string; clientSecret: string } | null;
  bootstrapStaffLogins: readonly string[];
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
  const resendKey = stringVar(env, "RESEND_API_KEY");
  let mailer: MailerConfig;
  if (resendKey) {
    if (devOutbox) {
      // A dev outbox would expose sign-in tokens on a production deployment.
      throw new Error("DEV_OUTBOX must not be set when RESEND_API_KEY is set. Remove DEV_OUTBOX for production.");
    }
    const from = stringVar(env, "EMAIL_FROM");
    if (!from) {
      throw new Error("EMAIL_FROM is not set. It is required when RESEND_API_KEY is set.");
    }
    mailer = { kind: "resend", apiKey: resendKey, from };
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
    mailer,
    devOutbox,
  };
}
