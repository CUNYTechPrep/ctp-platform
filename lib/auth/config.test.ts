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

  it("selects Resend when RESEND_API_KEY is set and requires EMAIL_FROM", () => {
    expect(readAuthConfig({ ...BASE, RESEND_API_KEY: "re_test", EMAIL_FROM: "CTP <no-reply@example.org>" }).mailer).toEqual({
      kind: "resend",
      apiKey: "re_test",
      from: "CTP <no-reply@example.org>",
    });
    expect(() => readAuthConfig({ ...BASE, RESEND_API_KEY: "re_test" })).toThrow(/EMAIL_FROM is not set/);
  });

  it("refuses DEV_OUTBOX alongside Resend, so tokens cannot leak from production", () => {
    expect(() =>
      readAuthConfig({ ...BASE, DEV_OUTBOX: "1", RESEND_API_KEY: "re_test", EMAIL_FROM: "a@example.org" }),
    ).toThrow(/DEV_OUTBOX must not be set/);
  });
});
