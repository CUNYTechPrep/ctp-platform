import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { gitHubAccounts } from "./github-account";

const ana = { id: 4021, login: "Ana-Reyes", name: " Ana Reyes ", type: "User" };
const answering = (body: unknown, status = 200) => vi.fn<typeof fetch>(async () => Response.json(body, { status }));

describe("looking up a GitHub login", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it("gives the account's number, its login in lowercase and the name", async () => {
    const send = answering(ana);
    expect(await gitHubAccounts({ clientId: "app", clientSecret: "made-up" }, send)("ana-reyes")).toEqual({ ok: true, account: { id: "4021", login: "ana-reyes", name: "Ana Reyes" } });
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("https://api.github.com/users/ana-reyes");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Basic ${btoa("app:made-up")}`);
  });

  it("asks without a key when the app has none", async () => {
    const send = answering({ ...ana, name: null });
    expect(await gitHubAccounts(null, send)("ana-reyes")).toMatchObject({ ok: true, account: { name: null } });
    expect(new Headers(send.mock.calls[0]![1]?.headers).has("authorization")).toBe(false);
  });

  it.each([
    ["nobody has the login", answering({}, 404), "missing"],
    ["it's an organization", answering({ ...ana, type: "Organization" }), "missing"],
    ["there were too many requests", answering({}, 403), "unavailable"],
    ["the answer is something else", answering({ hello: true }), "unavailable"],
    ["GitHub can't be reached", vi.fn<typeof fetch>(async () => Promise.reject(new TypeError("no network"))), "unavailable"],
  ])("says so when %s", async (_, send, reason) => {
    expect(await gitHubAccounts(null, send)("ana-reyes")).toEqual({ ok: false, reason });
  });
});
