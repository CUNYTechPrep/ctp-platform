import { describe, expect, it } from "vitest";

import { judgeCrowd, NO_PROBLEM, openAtOnce } from "./crowd.mjs";

describe("judgeCrowd", () => {
  it("passes when everyone gets the page", () => {
    expect(judgeCrowd([200, 200, 200])).toEqual({ ok: true, reasons: [] });
  });

  it("counts each other answer", () => {
    expect(judgeCrowd([200, 500, 500, "TimeoutError"])).toEqual({
      ok: false,
      reasons: ["2 of 4 people got HTTP 500", "1 of 4 people got TimeoutError instead of the problem"],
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
      heading: "Coat check",
      fetchPage: async (_url, { headers }) => {
        most = Math.max(most, ++open);
        cookies.add(headers.cookie);
        await new Promise((resolve) => setTimeout(resolve, 5));
        open--;
        return new Response("<h1>Coat check</h1>");
      },
    });
    expect(answers).toEqual([200, 200, 200, 200, 200]);
    expect(most).toBe(5);
    expect([...cookies]).toEqual(["session=1"]);
  });

  it("doesn't take a status of 200 for the page", async () => {
    const pages = ["<h1 class=\"big\">Coat check</h1>", "<h1>This page couldn't load</h1>", ""];
    const answers = await openAtOnce("http://127.0.0.1/x", { size: 3, cookie: "", heading: "Coat check", fetchPage: async () => new Response(pages.shift()) });
    expect(answers).toEqual([200, NO_PROBLEM, NO_PROBLEM]);
    expect(judgeCrowd(answers).reasons).toEqual(["2 of 3 people got a page without the problem"]);
  });

  it("gives back what went wrong when a request fails", async () => {
    const refused = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    expect(await openAtOnce("http://127.0.0.1/x", { size: 1, cookie: "", heading: "Coat check", fetchPage: () => Promise.reject(refused) })).toEqual(["ECONNREFUSED"]);
  });
});
