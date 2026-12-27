import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMemoryStore, type KeyValueStore } from "../auth/rate-limit";
import { readSent } from "../dev-sent";
import { AN_HOUR, MOST_CHARACTERS, postToSlack, slackBody, type SlackMessage } from "./post";
import { readChannels, SLACK_TEAMS } from "./teams";

const TOKEN = "xoxb-made-up";
const LIVE = { SLACK_BOT_TOKEN: TOKEN, SLACK_CHANNELS: "events=C0EVENTS00, admin=C0ADMIN000", BETTER_AUTH_URL: "https://platform.example" };
const answer = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
const HELLO = { text: "Demo night has 40 RSVPs." };

let store: KeyValueStore;
let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  store = createMemoryStore();
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  expect(JSON.stringify(logged.mock.calls)).not.toMatch(/xoxb|RSVPs|C0EVENTS/);
  vi.restoreAllMocks();
});

describe("a post", () => {
  it("goes to the team's own channel, with a link to a page of the platform", async () => {
    const fetcher = answer({ ok: true });
    expect(await postToSlack("events", { ...HELLO, path: "/admin/cohorts" }, { env: LIVE, store, fetcher })).toEqual({ posted: true });
    const [address, init] = fetcher.mock.calls[0]!;
    expect(address).toBe("https://slack.com/api/chat.postMessage");
    expect(init).toMatchObject({ method: "POST", redirect: "manual", headers: { authorization: `Bearer ${TOKEN}` } });
    expect(JSON.parse(init!.body as string)).toMatchObject({ channel: "C0EVENTS00", blocks: [{ text: { type: "plain_text", text: HELLO.text } }, { text: { type: "mrkdwn", text: "<https://platform.example/admin/cohorts|Open it on the platform>" } }] });
  });

  it("can't tag anyone or make a link of its own", () => {
    const body = slackBody("C0EVENTS00", { text: "Hi <!channel> <@U012ABCDEF> @here & @Everyone" }, "https://platform.example")!;
    expect(body.text).toBe("Hi &lt;!channel&gt; &lt;@U012ABCDEF&gt; @\u2060here &amp; @\u2060Everyone");
    expect(body.blocks).toEqual([{ type: "section", text: { type: "plain_text", emoji: false, text: "Hi <!channel> <@U012ABCDEF> @\u2060here & @\u2060Everyone" } }]);
    expect(body).toMatchObject({ mrkdwn: false, parse: "none", link_names: false, unfurl_links: false, unfurl_media: false });
  });

  it.each<[string, SlackMessage]>([
    ["is empty", { text: "  " }],
    ["is too long", { text: "a ".repeat(MOST_CHARACTERS) }],
    ["has an email address", { text: "Ask ana.ruiz@example.com about it." }],
    ["has a link", { text: "See https://example.org/x" }],
    ["has a key", { text: "Use sk-abc123def456ghi789jkl for it" }],
    ["isn't a text", { text: { toString: () => "x" } as never }],
    ["links to another site", { ...HELLO, path: "https://example.org" }],
    ["links to another site without saying so", { ...HELLO, path: "//example.org" }],
    ["links to an address that isn't a page", { ...HELLO, path: "/api/me" }],
    ["links to a page with something after it", { ...HELLO, path: "/me?to=x" }],
    ["could leave its link", { ...HELLO, path: "/x|hey> <!channel>" }],
  ])("doesn't go out when it %s", async (_name, message) => {
    const fetcher = answer({ ok: true });
    expect(await postToSlack("events", message, { env: LIVE, store, fetcher })).toEqual({ posted: false, why: "message" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("is off without a token, without a channel, and for a team that isn't one", async () => {
    const fetcher = answer({ ok: true });
    for (const env of [{ ...LIVE, SLACK_BOT_TOKEN: "" }, { ...LIVE, SLACK_BOT_TOKEN: "xoxp-a-person" }, { ...LIVE, SLACK_CHANNELS: "admin=C0ADMIN000" }]) expect(await postToSlack("events", HELLO, { env, store, fetcher })).toEqual({ posted: false, why: "off" });
    expect(await postToSlack("C0ADMIN000" as never, HELLO, { env: LIVE, store, fetcher })).toEqual({ posted: false, why: "off" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("stops at the limit of the hour, for that team only", async () => {
    const fetcher = answer({ ok: true });
    for (let at = 0; at < AN_HOUR.max; at += 1) await postToSlack("events", HELLO, { env: LIVE, store, fetcher });
    expect(await postToSlack("events", HELLO, { env: LIVE, store, fetcher })).toEqual({ posted: false, why: "too many" });
    expect(fetcher).toHaveBeenCalledTimes(AN_HOUR.max);
    expect(await postToSlack("admin", HELLO, { env: LIVE, store, fetcher })).toEqual({ posted: true });
  });

  it.each([
    ["says no", answer({ ok: false, error: "not_in_channel" }), { problem: "slack.post.refused", team: "events", status: 200, slack: "not_in_channel" }],
    ["says no in its own words", answer({ ok: false, error: "Ana wrote this" }), { problem: "slack.post.refused", slack: "other" }],
    ["isn't well", answer("<html>", 503), { problem: "slack.post.refused", status: 503 }],
    ["doesn't answer", vi.fn<typeof fetch>(async () => { throw new DOMException("too late", "TimeoutError"); }), { problem: "slack.post.no_answer" }],
  ])("doesn't break anything when Slack %s", async (_name, fetcher, line) => {
    expect(await postToSlack("events", HELLO, { env: LIVE, store, fetcher })).toEqual({ posted: false, why: "slack" });
    expect(logged.mock.calls).toEqual([[expect.objectContaining(line)]]);
  });

  it("only gets kept on your own computer, also with a token", async () => {
    const fetcher = answer({ ok: true });
    expect(await postToSlack("matching", { ...HELLO, path: "/me" }, { env: { ...LIVE, DEV_OUTBOX: "1" }, store, fetcher })).toEqual({ posted: true });
    expect(await readSent(store, "slack")).toEqual([]);
    const here = { BETTER_AUTH_URL: "http://localhost:8787", DATABASE_URL: "postgresql://a:b@localhost:5432/c" };
    await postToSlack("matching", { ...HELLO, path: "/me" }, { env: { ...LIVE, ...here, DEV_OUTBOX: "1" }, store, fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await readSent(store, "slack")).toEqual([expect.objectContaining({ team: "matching", text: HELLO.text, link: "/me" })]);
  });
});

describe("the channels", () => {
  it("are only channels, and never a person or a direct message", () => {
    expect(readChannels("events=C0EVENTS00,admin = C0ADMIN000 , partners=U012ABCDEF, matching=D012ABCDEF, nobody=C0NOBODY00, showcase=#showcase")).toEqual({ events: "C0EVENTS00", admin: "C0ADMIN000" });
    expect(readChannels(undefined)).toEqual({});
  });

  it("are for the same teams as the TPM brief", () => {
    expect([...readFileSync("scripts/tpm-brief/teams.mjs", "utf8").matchAll(/id: "(\w+)"/g)].map(([, id]) => id).sort()).toEqual([...SLACK_TEAMS].sort());
  });
});
