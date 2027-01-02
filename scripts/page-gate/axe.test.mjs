import { describe, expect, it } from "vitest";

import { axeReasons, findProblems } from "./axe.mjs";

describe("findProblems", () => {
  it.each([["dark", "light"], ["light", "dark"]])("refuses a page that opened in the %s instead of the %s, before it changes the theme", async (opened, scheme) => {
    const changed = [];
    const tab = { evaluate: async () => opened, emulateMedia: async (to) => changed.push(to) };
    await expect(findProblems(tab, scheme)).rejects.toThrow(`theme not applied: it opened in the ${opened}`);
    expect(changed).toEqual([]);
  });
});

describe("axeReasons", () => {
  const place = { target: "#a > h3", html: "<h3>Rules</h3>", why: "Heading order invalid" };
  it("says which rule, where, and why", () => {
    expect(axeReasons([{ id: "heading-order", help: "Heading levels should only increase by one", count: 1, places: [place], scheme: "light" }])).toEqual(["accessibility (heading-order): Heading levels should only increase by one, 1 place: #a > h3 <h3>Rules</h3> (Heading order invalid)"]);
  });
  it("says when it's only looked at in the dark, and how many there are", () => {
    const [reason] = axeReasons([{ id: "color-contrast", help: "Too faint", count: 5, places: [place, { ...place, why: "" }], scheme: "dark" }]);
    expect(reason).toBe("accessibility (color-contrast, in the dark): Too faint, 5 places: #a > h3 <h3>Rules</h3> (Heading order invalid) | #a > h3 <h3>Rules</h3>");
  });
  it("has nothing to say about a page without problems", () => expect(axeReasons([])).toEqual([]));
});
