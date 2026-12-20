import { describe, expect, it } from "vitest";
import { REFUSAL_MESSAGES } from "./policy";
import { RATE_LIMIT_MESSAGE, signInErrorMessage } from "./messages";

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
    expect(signInErrorMessage("INVALID_TOKEN")).toContain("invalid");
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
