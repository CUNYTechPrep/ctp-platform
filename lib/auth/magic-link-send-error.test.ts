import { afterEach, describe, expect, it, vi } from "vitest";
import { MailerError } from "../email";
import { magicLinkSendError } from "./create-auth";
import { EMAIL_BUSY_MESSAGE } from "./messages";

describe("magicLinkSendError", () => {
  afterEach(() => void vi.restoreAllMocks());

  it("logs the failure kind and code only, and returns the page copy", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = magicLinkSendError(new MailerError("busy", "E_RATE_LIMIT_EXCEEDED"));
    expect(error.statusCode).toBe(429);
    expect(error.body).toMatchObject({ code: "email_busy", message: EMAIL_BUSY_MESSAGE });
    expect(log.mock.calls).toEqual([[expect.objectContaining({ problem: "auth.email.not_sent", failure: "busy", code: "E_RATE_LIMIT_EXCEEDED" })]]);
  });

  it("does not log the message of an unexpected error, which may hold the address or link", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = magicLinkSendError(new Error("to ana@example.com token=abc"));
    expect(error.body).toMatchObject({ code: "email_unavailable" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("ana@example.com");
    expect(JSON.stringify(log.mock.calls)).not.toContain("token=abc");
  });
});
