import { describe, expect, it } from "vitest";
import { postToSlack, threadsFrom, webhookFrom } from "./slack.mjs";

const webhook = "https://hooks.slack.com/services/made/up";

describe("webhookFrom", () => {
  it("takes a Slack address only, and doesn't repeat a wrong one", () => {
    expect(webhookFrom(` ${webhook}\n`)).toBe(webhook);
    expect(() => webhookFrom("")).toThrow(/TPM_BRIEF_SLACK_WEBHOOK/);
    let message = "";
    try {
      webhookFrom("https://evil.example/secret");
    } catch (error) {
      message = error.message;
    }
    expect(message).toMatch(/isn't a Slack webhook/);
    expect(message.includes("secret")).toBe(false);
  });
});

describe("threadsFrom", () => {
  it("reads a thread per team, or none", () => {
    expect(threadsFrom("")).toEqual({});
    expect(threadsFrom('{"events":"1801234567.123456"}')).toEqual({ events: "1801234567.123456" });
    for (const value of ["events", "null", '{"events": 1801234567.1}', '{"events":"https://slack.com/x"}']) expect(() => threadsFrom(value)).toThrow(/TPM_BRIEF_THREADS/);
  });
});

describe("postToSlack", () => {
  it("posts once, in the team's thread when it has one", async () => {
    const sent = [];
    const fetcher = async (url, init) => {
      sent.push([url, JSON.parse(init.body)]);
      return new Response("ok");
    };
    await postToSlack(webhook, "Hi", "1801234567.123456", fetcher);
    await postToSlack(webhook, "Hi", undefined, fetcher);
    expect(sent[0]).toEqual([webhook, { text: "Hi", unfurl_links: false, unfurl_media: false, thread_ts: "1801234567.123456" }]);
    expect("thread_ts" in sent[1][1]).toBe(false);
  });
  it("fails without a second try, and without the address", async () => {
    let tries = 0;
    const errors = [];
    for (const fetcher of [
      async () => new Response("invalid_token", { status: 403 }),
      async () => {
        tries += 1;
        throw new Error(webhook);
      },
    ]) {
      errors.push((await postToSlack(webhook, "Hi", undefined, fetcher).catch((error) => error)).message);
    }
    expect(errors).toEqual(["Slack answered 403", "Slack didn't answer"]);
    expect(tries).toBe(1);
    const lost = await postToSlack(webhook, "Hi", undefined, async () => Promise.reject(new Error("timeout"))).catch((error) => error);
    expect(lost.unknown).toBe(true);
  });
});
