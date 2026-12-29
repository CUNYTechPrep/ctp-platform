import { describe, expect, it } from "vitest";
import { REFUSAL_MESSAGES } from "./policy";
import {
  EMAIL_BUSY_MESSAGE,
  EMAIL_DAILY_LIMIT_MESSAGE,
  EMAIL_UNAVAILABLE_MESSAGE,
  EMAIL_UNDELIVERABLE_MESSAGE,
  RATE_LIMIT_MESSAGE,
  emailFailureRefusal,
  signInErrorMessage,
} from "./messages";

describe("signInErrorMessage", () => {
  it("returns null when there is no error", () => {
    expect(signInErrorMessage(null)).toBeNull();
    expect(signInErrorMessage(undefined)).toBeNull();
    expect(signInErrorMessage("")).toBeNull();
  });

  it("maps every policy refusal to its fixed copy", () => {
    expect(signInErrorMessage("sign_in_not_invited")).toBe(REFUSAL_MESSAGES.sign_in_not_invited);
    expect(signInErrorMessage("sign_in_method_not_allowed")).toBe(REFUSAL_MESSAGES.sign_in_method_not_allowed);
    expect(signInErrorMessage("account_suspended")).toBe(REFUSAL_MESSAGES.account_suspended);
  });

  it("maps rate limit and link errors", () => {
    expect(signInErrorMessage("rate_limited")).toBe(RATE_LIMIT_MESSAGE);
    expect(signInErrorMessage("INVALID_TOKEN")).toContain("already used or is too old");
    expect(signInErrorMessage("code_time_over")).toBe("You ran out of time to type your code. Ask for a new link below.");
  });

  it("never echoes an unknown code", () => {
    const message = signInErrorMessage("<script>alert(1)</script>");
    expect(message).not.toContain("<script>");
    expect(message).toBe("Sign-in did not complete. Try again, or ask CTP staff for help.");
  });

  it("does not treat prototype keys as codes", () => {
    expect(signInErrorMessage("constructor")).toBe("Sign-in did not complete. Try again, or ask CTP staff for help.");
    expect(signInErrorMessage("__proto__")).toBe("Sign-in did not complete. Try again, or ask CTP staff for help.");
  });
});

describe("emailFailureRefusal", () => {
  it("tells the person the daily email limit is used up, and that retrying soon will not help", () => {
    expect(emailFailureRefusal("daily_limit")).toEqual({
      code: "email_daily_limit",
      message: EMAIL_DAILY_LIMIT_MESSAGE,
      status: "SERVICE_UNAVAILABLE",
    });
    expect(EMAIL_DAILY_LIMIT_MESSAGE).toMatch(/today/);
  });

  it("asks the person to wait a minute when sending is throttled", () => {
    expect(emailFailureRefusal("busy")).toEqual({ code: "email_busy", message: EMAIL_BUSY_MESSAGE, status: "TOO_MANY_REQUESTS" });
  });

  it("asks for another address when the recipient cannot get mail", () => {
    expect(emailFailureRefusal("undeliverable")).toEqual({
      code: "email_undeliverable",
      message: EMAIL_UNDELIVERABLE_MESSAGE,
      status: "BAD_REQUEST",
    });
  });

  it("gives one message for problems the person cannot fix", () => {
    for (const failure of ["not_configured", "unavailable", "failed"] as const) {
      expect(emailFailureRefusal(failure)).toEqual({
        code: "email_unavailable",
        message: EMAIL_UNAVAILABLE_MESSAGE,
        status: "SERVICE_UNAVAILABLE",
      });
    }
  });
});
