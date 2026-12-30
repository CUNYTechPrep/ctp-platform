import { describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "./auth/rate-limit";
import {
  cloudflareMailerError,
  createCloudflareMailer,
  createDevMailer,
  createUnconfiguredMailer,
  invitationMessage,
  isEmailBinding,
  magicLinkMessage,
  MailerError,
  parseSender,
  readOutbox,
  type EmailBinding,
} from "./email";

const URL_WITH_TOKEN = "http://localhost:8787/api/auth/magic-link/verify?token=abc&callbackURL=%2F";

describe("magicLinkMessage", () => {
  it("builds a plain-text and HTML message around the link", () => {
    const message = magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN });
    expect(message.subject).toBe("Your CTP sign-in link");
    expect(message.text).toContain(URL_WITH_TOKEN);
    expect(message.text).toContain("expires in 15 minutes");
    expect(message.html).toContain(`href="${URL_WITH_TOKEN.replaceAll("&", "&amp;")}"`);
  });

  it("escapes HTML in the link", () => {
    const message = magicLinkMessage({ to: "a@example.com", url: 'http://x/"><script>' });
    expect(message.html).not.toContain("<script>");
    expect(message.html).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("invitationMessage", () => {
  const invitation = { to: "ana@example.com", role: "Mentor", expiresAt: new Date("2027-01-15T17:00:00Z"), signInUrl: "http://x/sign-in", githubLogin: null };

  it("gives the person their own link, when it ends, and how to sign in after", () => {
    const { text, html } = invitationMessage({ ...invitation, link: "http://x/invite/abc" });
    for (const words of ["Your role: Mentor.", "http://x/invite/abc", "ana@example.com", "January 15, 2027", "http://x/sign-in"]) expect(text).toContain(words);
    expect(html).toContain('href="http://x/invite/abc"');
    // What they need comes before the button.
    expect(text.indexOf("You need your phone and about 5 minutes.")).toBeLessThan(text.indexOf("http://x/invite/abc"));
    expect(text).toContain("You need your phone and about 5 minutes.");
    expect(text).toContain("It works once, until January 15, 2027. If you stop halfway, ask for a new link on the sign-in page.");
  });

  it("sends someone who uses GitHub to the sign-in page, and names the account", () => {
    expect(invitationMessage({ ...invitation, link: null }).text).toContain("the GitHub account that has ana@example.com as a verified email");
    expect(invitationMessage({ ...invitation, link: null, githubLogin: "ana-gh" }).text).toContain("your GitHub account @ana-gh");
  });
});

// Compile-time check: the real binding type from `wrangler types` fits EmailBinding.
const realBindingFits = (binding: SendEmail): EmailBinding => binding;
void realBindingFits;

function codedError(code: string, message = "provider message with ana@example.com"): Error {
  return Object.assign(new Error(message), { code });
}

describe("parseSender", () => {
  it("accepts a bare address", () => {
    expect(parseSender("no-reply@example.org")).toBe("no-reply@example.org");
  });

  it("splits a display name from the address", () => {
    expect(parseSender("CUNY Tech Prep <no-reply@example.org>")).toEqual({ name: "CUNY Tech Prep", email: "no-reply@example.org" });
    expect(parseSender('"CUNY Tech Prep" <no-reply@example.org>')).toEqual({ name: "CUNY Tech Prep", email: "no-reply@example.org" });
  });

  it("rejects values that are not an address", () => {
    expect(parseSender("CUNY Tech Prep")).toBeNull();
    expect(parseSender("<no-reply@example.org>")).toBeNull();
    expect(parseSender("CTP <not-an-address>")).toBeNull();
    expect(parseSender("a@b@example.org")).toBeNull();
  });
});

describe("isEmailBinding", () => {
  it("needs an object with a send method", () => {
    expect(isEmailBinding({ send: async () => ({ messageId: "m" }) })).toBe(true);
    expect(isEmailBinding(undefined)).toBe(false);
    expect(isEmailBinding("EMAIL")).toBe(false);
    expect(isEmailBinding({})).toBe(false);
  });
});

describe("createCloudflareMailer", () => {
  it("sends the message through the binding with the configured sender", async () => {
    const send = vi.fn(async () => ({ messageId: "m-1" }));
    const from = { name: "CUNY Tech Prep", email: "no-reply@example.org" };
    const mailer = createCloudflareMailer({ binding: { send }, from });
    const message = magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN });
    await mailer.send(message);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      to: "ana@example.com",
      from,
      subject: "Your CTP sign-in link",
      text: message.text,
      html: message.html,
    });
  });

  it("turns the daily limit into a daily_limit failure", async () => {
    const send = vi.fn(async () => {
      throw codedError("E_DAILY_LIMIT_EXCEEDED");
    });
    const mailer = createCloudflareMailer({ binding: { send }, from: "no-reply@example.org" });
    const error = await mailer.send(magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailerError);
    expect((error as MailerError).failure).toBe("daily_limit");
    expect((error as MailerError).code).toBe("E_DAILY_LIMIT_EXCEEDED");
  });

  it("keeps the address and the provider message out of the error", async () => {
    const send = vi.fn(async () => {
      throw codedError("E_RECIPIENT_SUPPRESSED");
    });
    const mailer = createCloudflareMailer({ binding: { send }, from: "no-reply@example.org" });
    const error = await mailer.send(magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN })).catch((e: unknown) => e);
    expect(String(error)).toContain("E_RECIPIENT_SUPPRESSED");
    expect(String(error)).not.toContain("ana@example.com");
    expect(String(error)).not.toContain("token=abc");
  });
});

describe("cloudflareMailerError", () => {
  it.each([
    ["E_DAILY_LIMIT_EXCEEDED", "daily_limit"],
    ["E_RATE_LIMIT_EXCEEDED", "busy"],
    ["E_RECIPIENT_SUPPRESSED", "undeliverable"],
    ["E_DELIVERY_FAILED", "undeliverable"],
    ["E_SENDER_NOT_VERIFIED", "not_configured"],
    ["E_SENDER_DOMAIN_NOT_AVAILABLE", "not_configured"],
    ["E_SENDER_DOMAIN_NOT_CONFIGURED", "not_configured"],
    ["E_RECIPIENT_NOT_ALLOWED", "not_configured"],
    ["E_RECIPIENT_PLAN_RESTRICTED", "not_configured"],
    ["E_ACCOUNT_SUSPENDED", "not_configured"],
    ["E_EMAIL_SENDING_NOT_READY", "unavailable"],
    ["E_INTERNAL_SERVER_ERROR", "unavailable"],
    ["E_VALIDATION_ERROR", "failed"],
    ["E_SOMETHING_NEW", "failed"],
  ])("maps %s to %s", (code, failure) => {
    const error = cloudflareMailerError(codedError(code));
    expect(error.failure).toBe(failure);
    expect(error.code).toBe(code);
  });

  it("treats errors without a code as failed and keeps no detail from them", () => {
    const error = cloudflareMailerError(new TypeError("bad argument ana@example.com"));
    expect(error.failure).toBe("failed");
    expect(error.code).toBeNull();
    expect(error.message).not.toContain("ana@example.com");
  });

  it("drops a code that is not of the documented shape", () => {
    const error = cloudflareMailerError(codedError("ana@example.com"));
    expect(error.code).toBeNull();
    expect(error.message).not.toContain("ana@example.com");
  });
});

describe("createDevMailer", () => {
  it("logs the message and keeps the last one per address in the outbox", async () => {
    const store = createMemoryStore();
    const lines: string[] = [];
    const mailer = createDevMailer({ store, log: (line) => lines.push(line), now: () => new Date("2026-12-19T12:00:00Z") });
    await mailer.send(magicLinkMessage({ to: "Ana@Example.com", url: "http://first" }));
    await mailer.send(magicLinkMessage({ to: "ana@example.com", url: "http://second" }));
    expect(lines.join("\n")).toContain("http://first");
    const entry = await readOutbox(store, "ANA@example.com");
    expect(entry?.text).toContain("http://second");
    expect(entry?.sentAt).toBe("2026-12-19T12:00:00.000Z");
  });

  it("does not store anything when no store is given", async () => {
    const mailer = createDevMailer({ store: null, log: () => {} });
    await expect(mailer.send(magicLinkMessage({ to: "a@example.com", url: "http://x" }))).resolves.toBeUndefined();
  });
});

describe("createUnconfiguredMailer", () => {
  it("fails closed with a message that names the settings", async () => {
    const error = await createUnconfiguredMailer()
      .send(magicLinkMessage({ to: "a@example.com", url: "http://x" }))
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailerError);
    expect((error as MailerError).failure).toBe("not_configured");
    expect(String(error)).toMatch(/EMAIL_FROM/);
    expect(String(error)).toMatch(/DEV_OUTBOX/);
  });
});
