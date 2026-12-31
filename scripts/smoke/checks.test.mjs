import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { discoverRoutes, matchesPattern } from "../page-gate/discover.mjs";
import { CHECKS, HOMEWORK, PEOPLE, readingIt } from "./checks.mjs";
import { ALL_OF_IT, CODE } from "./homework.mjs";

const ALL = [...CHECKS, HOMEWORK, readingIt("Someone", "an-id")];

describe("the smoke tests", () => {
  // A page that moved is found here, in seconds, and not only in the browser.
  it("open pages that are there", () => {
    const routes = new Set(discoverRoutes(fileURLToPath(new URL("../../app", import.meta.url))).pages.map(({ pattern }) => pattern));
    for (const { route, path } of ALL) {
      expect(routes, route).toContain(route);
      expect(matchesPattern(route, path), path).toBe(true);
    }
  });

  it("have a page that works for every kind of person, with something to look for on it", () => {
    for (const { id } of PEOPLE) expect(CHECKS.filter(({ who, expect: { kind }, sees }) => who === id && kind === "page" && sees.length > 0), id).not.toHaveLength(0);
  });

  it("look for something on every page that should open", () => {
    for (const { path, expect: { kind }, sees } of ALL) expect(sees.length > 0, path).toBe(kind === "page");
  });

  it("look for all of the code, not for a piece of it or for the starter", () => {
    const starter = readFileSync(new URL("../../examples/homework/spring-2027/week-02/01-coat-check/starter.ts", import.meta.url), "utf8");
    // The code box has no line breaks in its text.
    expect(CODE.split("\n").join("")).toMatch(ALL_OF_IT);
    expect(CODE).toMatch(ALL_OF_IT);
    expect(starter).not.toMatch(ALL_OF_IT);
    for (const line of CODE.split("\n").filter((text) => text.trim())) expect(CODE.replace(line, ""), line).not.toMatch(ALL_OF_IT);
  });
});
