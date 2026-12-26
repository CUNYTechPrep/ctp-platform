import { describe, expect, it } from "vitest";
import { readAuthConfig } from "./config";

const SECRET = "x".repeat(48);
const BASE = { BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: "http://localhost:8787" };

describe("readAuthConfig", () => {
  it("reads the minimum local configuration (no mailer, no GitHub)", () => {
    const config = readAuthConfig({ ...BASE });
    expect(config).toEqual({
      secret: SECRET,
      baseURL: "http://localhost:8787",
      github: null,
      bootstrapStaffLogins: [],
      turnstile: null,
      mailer: { kind: "none" },
      devOutbox: false,
    });
  });

  it("requires a secret of at least 32 characters, and never echoes it", () => {
    expect(() => readAuthConfig({ BETTER_AUTH_URL: BASE.BETTER_AUTH_URL })).toThrow(/BETTER_AUTH_SECRET is not set/);
    expect(() => readAuthConfig({ ...BASE, BETTER_AUTH_SECRET: "short-secret-value" })).toThrow(
      /at least 32 characters/,
    );
    try {
      readAuthConfig({ ...BASE, BETTER_AUTH_SECRET: "short-secret-value" });
    } catch (error) {
      expect(String(error)).not.toContain("short-secret-value");
    }
  });

  it("treats a blank secret as missing", () => {
    expect(() => readAuthConfig({ ...BASE, BETTER_AUTH_SECRET: "   " })).toThrow(/not set/);
  });

  it("requires BETTER_AUTH_URL to be an http(s) origin without a path", () => {
    expect(() => readAuthConfig({ BETTER_AUTH_SECRET: SECRET })).toThrow(/BETTER_AUTH_URL is not set/);
    expect(() => readAuthConfig({ ...BASE, BETTER_AUTH_URL: "ftp://example.org" })).toThrow(/http or https/);
    expect(() => readAuthConfig({ ...BASE, BETTER_AUTH_URL: "not a url" })).toThrow(/http or https/);
    expect(readAuthConfig({ ...BASE, BETTER_AUTH_URL: "https://ctp.example.org/" }).baseURL).toBe(
      "https://ctp.example.org",
    );
  });

  it("enables GitHub only when both client id and secret are set", () => {
    expect(readAuthConfig({ ...BASE, GITHUB_CLIENT_ID: "id" }).github).toBeNull();
    expect(readAuthConfig({ ...BASE, GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "s" }).github).toEqual({
      clientId: "id",
      clientSecret: "s",
    });
  });

  it("checks for a person only when both of Turnstile's keys are set", () => {
    expect(readAuthConfig({ ...BASE, TURNSTILE_SITE_KEY: "site" }).turnstile).toBeNull();
    expect(readAuthConfig({ ...BASE, TURNSTILE_SECRET_KEY: "secret" }).turnstile).toBeNull();
    expect(readAuthConfig({ ...BASE, TURNSTILE_SITE_KEY: "site", TURNSTILE_SECRET_KEY: "secret" }).turnstile).toEqual({ siteKey: "site", secretKey: "secret" });
  });

  it("parses the bootstrap list", () => {
    expect(readAuthConfig({ ...BASE, BOOTSTRAP_STAFF_GITHUB_LOGINS: "Ryan-Test, second " }).bootstrapStaffLogins).toEqual([
      "ryan-test",
      "second",
    ]);
  });

  it("selects the dev outbox only with DEV_OUTBOX=1", () => {
    expect(readAuthConfig({ ...BASE, DEV_OUTBOX: "1" }).mailer).toEqual({ kind: "dev-outbox" });
    expect(readAuthConfig({ ...BASE, DEV_OUTBOX: "1" }).devOutbox).toBe(true);
    expect(readAuthConfig({ ...BASE, DEV_OUTBOX: "true" }).devOutbox).toBe(false);
    expect(readAuthConfig({ ...BASE, DEV_OUTBOX: "" }).mailer).toEqual({ kind: "none" });
  });

  it("selects Cloudflare Email Service when EMAIL_FROM is set and EMAIL is bound", () => {
    const binding = { send: async () => ({ messageId: "m" }) };
    expect(readAuthConfig({ ...BASE, EMAIL: binding, EMAIL_FROM: "CTP <no-reply@example.org>" }).mailer).toEqual({
      kind: "cloudflare",
      binding,
      from: { name: "CTP", email: "no-reply@example.org" },
    });
    expect(readAuthConfig({ ...BASE, EMAIL: binding, EMAIL_FROM: "no-reply@example.org" }).mailer).toEqual({
      kind: "cloudflare",
      binding,
      from: "no-reply@example.org",
    });
  });

  it("ignores the EMAIL binding without EMAIL_FROM, as under wrangler dev", () => {
    const binding = { send: async () => ({ messageId: "m" }) };
    expect(readAuthConfig({ ...BASE, EMAIL: binding }).mailer).toEqual({ kind: "none" });
    expect(readAuthConfig({ ...BASE, EMAIL: binding, DEV_OUTBOX: "1" }).mailer).toEqual({ kind: "dev-outbox" });
  });

  it("requires the EMAIL binding when EMAIL_FROM is set", () => {
    expect(() => readAuthConfig({ ...BASE, EMAIL_FROM: "no-reply@example.org" })).toThrow(/EMAIL send_email binding is missing/);
    expect(() => readAuthConfig({ ...BASE, EMAIL: "not a binding", EMAIL_FROM: "no-reply@example.org" })).toThrow(
      /EMAIL send_email binding is missing/,
    );
  });

  it("rejects an EMAIL_FROM that is not an address, without echoing it", () => {
    const binding = { send: async () => ({ messageId: "m" }) };
    const error = (() => {
      try {
        readAuthConfig({ ...BASE, EMAIL: binding, EMAIL_FROM: "zz-unique-sender-value" });
      } catch (e) {
        return e;
      }
      return null;
    })();
    expect(String(error)).toMatch(/EMAIL_FROM must be an address/);
    expect(String(error)).not.toContain("zz-unique-sender-value");
  });

  it("refuses DEV_OUTBOX alongside EMAIL_FROM, so tokens cannot leak from production", () => {
    const binding = { send: async () => ({ messageId: "m" }) };
    expect(() => readAuthConfig({ ...BASE, DEV_OUTBOX: "1", EMAIL: binding, EMAIL_FROM: "a@example.org" })).toThrow(
      /DEV_OUTBOX must not be set/,
    );
  });
});
