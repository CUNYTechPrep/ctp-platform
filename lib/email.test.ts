import { describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "./auth/rate-limit";
import {
  createDevMailer,
  createResendMailer,
  createUnconfiguredMailer,
  magicLinkMessage,
  readOutbox,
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

describe("createResendMailer", () => {
  it("posts the message to the Resend API with a bearer key", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    const mailer = createResendMailer({ apiKey: "re_secret", from: "CTP <no-reply@example.org>", fetchImpl });
    await mailer.send(magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN }));
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_secret");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ from: "CTP <no-reply@example.org>", to: ["ana@example.com"], subject: "Your CTP sign-in link" });
  });

  it("throws with the status only, not the body or the key", async () => {
    const fetchImpl = vi.fn(async () => new Response("leaked body re_secret", { status: 422 }));
    const mailer = createResendMailer({ apiKey: "re_secret", from: "a@example.org", fetchImpl });
    const error = await mailer.send(magicLinkMessage({ to: "ana@example.com", url: URL_WITH_TOKEN })).catch((e: unknown) => e);
    expect(String(error)).toContain("HTTP 422");
    expect(String(error)).not.toContain("re_secret");
    expect(String(error)).not.toContain("leaked body");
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
    await expect(createUnconfiguredMailer().send(magicLinkMessage({ to: "a@example.com", url: "http://x" }))).rejects.toThrow(
      /RESEND_API_KEY/,
    );
  });
});
