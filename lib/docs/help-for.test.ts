import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { readDoc } from "../dev-help/text";
import { HELP_FOR } from "./help-for";

const page = (name: string) => readDoc(readFileSync(`content/docs/${name}.mdx`, "utf8"));
const exists = (to: string) => {
  const [name, part] = to.split("#");
  return page(name!).parts.some(({ id }) => id === (part ?? ""));
};
const code = globSync("{app,components}/**/*.tsx").filter((file) => !file.endsWith(".stories.tsx")).map((file) => readFileSync(file, "utf8"));

describe("the help icons", () => {
  it.each(Object.entries(HELP_FOR))("%s goes to a part that's there", (_about, to) => expect(exists(to)).toBe(true));
  it.each(Object.keys(HELP_FOR))("%s is next to something", (about) => expect(code.some((text) => text.includes(`"${about}"`))).toBe(true));
});

it("sends every other link to the help to a part that's there too", () => {
  const links = new Set(code.flatMap((text) => [...text.matchAll(/["`]\/docs\/([a-z-]+(?:#[a-z0-9-]+)?)["`]/g)].map(([, to]) => to!)));
  expect(links.size).toBeGreaterThan(10);
  expect([...links].filter((to) => !exists(to))).toEqual([]);
});
