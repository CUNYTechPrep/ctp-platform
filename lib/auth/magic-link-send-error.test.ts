import { describe, expect, it } from "vitest";
import { MailerError } from "../email";
import { magicLinkSendError } from "./create-auth";
import { EMAIL_BUSY_MESSAGE } from "./messages";

describe("magicLinkSendError", () => {
  it("logs the failure kind and code only, and returns the page copy", () => {
    const lines: string[] = [];
    const error = magicLinkSendError(new MailerError("busy", "E_RATE_LIMIT_EXCEEDED"), (line) => lines.push(line));
    expect(error.statusCode).toBe(429);
    expect(error.body).toMatchObject({ code: "email_busy", message: EMAIL_BUSY_MESSAGE });
    expect(lines).toEqual(["auth: magic-link email not sent: Email send failed (E_RATE_LIMIT_EXCEEDED)"]);
  });

  it("does not log the message of an unexpected error, which may hold the address or link", () => {
    const lines: string[] = [];
    const error = magicLinkSendError(new Error("to ana@example.com token=abc"), (line) => lines.push(line));
    expect(error.body).toMatchObject({ code: "email_unavailable" });
    expect(lines.join("\n")).not.toContain("ana@example.com");
    expect(lines.join("\n")).not.toContain("token=abc");
  });
});
