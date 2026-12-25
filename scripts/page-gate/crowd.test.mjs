import { describe, expect, it } from "vitest";

import { judgeCrowd, openAtOnce } from "./crowd.mjs";

describe("judgeCrowd", () => {
  it("passes when everyone gets the page", () => {
    expect(judgeCrowd([200, 200, 200])).toEqual({ ok: true, reasons: [] });
  });

  it("counts each other answer", () => {
    expect(judgeCrowd([200, 500, 500, "TimeoutError"])).toEqual({
      ok: false,
      reasons: ["2 of 4 people got HTTP 500 instead of the page", "1 of 4 people got TimeoutError instead of the page"],
    });
  });
});

describe("openAtOnce", () => {
  it("has every request open at the same time, with the viewer's cookie", async () => {
    let open = 0;
    let most = 0;
    const cookies = new Set();
    const answers = await openAtOnce("http://127.0.0.1/x", {
      size: 5,
      cookie: "session=1",
      fetchPage: async (_url, { headers }) => {
        most = Math.max(most, ++open);
        cookies.add(headers.cookie);
        await new Promise((resolve) => setTimeout(resolve, 5));
        open--;
        return new Response("page");
      },
    });
    expect(answers).toEqual([200, 200, 200, 200, 200]);
    expect(most).toBe(5);
    expect([...cookies]).toEqual(["session=1"]);
  });

  it("gives back what went wrong when a request fails", async () => {
    const refused = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    expect(await openAtOnce("http://127.0.0.1/x", { size: 1, cookie: "", fetchPage: () => Promise.reject(refused) })).toEqual(["ECONNREFUSED"]);
  });
});
