import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

import { storyOrder } from "../../scripts/stories/plugin";

const PAGE = readFileSync("components/docs/story-examples.tsx", "utf8");
const left = [...PAGE.matchAll(/"!\/(components\/[^"]+)"/g)].map((match) => match[1]!);
const shown = ["ui", "ctp", "homework"]
  .flatMap((folder) => readdirSync(`components/${folder}`).map((file) => `components/${folder}/${file}`))
  .filter((file) => file.endsWith(".stories.tsx") && !left.includes(file));

/** Everything a story is made of, in components and in itself. */
function parts(file: string, found = new Set<string>()): Set<string> {
  if (found.has(file)) return found;
  found.add(file);
  for (const [, from] of readFileSync(file, "utf8").matchAll(/^(?:import|export|\} from).*?"((?:@\/|\.)[^"]+)";$/gm)) {
    const path = from!.startsWith("@/") ? from!.slice(2) : join(dirname(file), from!);
    const next = [`${path}.tsx`, `${path}.ts`, path].find((each) => /\.tsx?$/.test(each) && existsSync(each));
    if (next && (next.startsWith("components/") || next.startsWith(".storybook/"))) parts(next, found);
  }
  return found;
}

describe("the stories on the design system page", () => {
  it("leaves out only files that are there", () => {
    for (const file of left) expect(existsSync(file), file).toBe(true);
    expect(shown.length).toBeGreaterThan(40);
  });

  it("explains each component on one page, above its stories", () => {
    const pages = readdirSync("content/docs").filter((file) => file.startsWith("design-")).map((file) => readFileSync(`content/docs/${file}`, "utf8"));
    const explained = pages.flatMap((page) =>
      page.split(/^## /m).slice(1).flatMap((part) => {
        const [, words, name] = /^[^\n]+\n+([\s\S]*?)<Stories of="([\w-]+)" \/>/.exec(part) ?? [];
        return name ? [{ name, words: words!.trim() }] : [];
      }),
    );
    // A new component? Give it a heading, what it's for, and <Stories of="its-file" />.
    expect(explained.map(({ name }) => name).sort()).toEqual(shown.map((file) => file.replace(/^.*\/|\.stories\.tsx$/g, "")).sort());
    for (const { name, words } of explained) expect(words.length, name).toBeGreaterThan(40);
  });

  it("finds every story in each file", () => {
    for (const file of shown) {
      const code = readFileSync(file, "utf8");
      expect(storyOrder(code), file).toEqual([...code.matchAll(/^export const (\w+)/gm)].map((match) => match[1]));
      expect(storyOrder(code), file).not.toEqual([]);
    }
  });

  it("shows no story that changes the browser itself to get ready", () => {
    for (const file of shown) {
      for (const story of readFileSync(file, "utf8").split(/^export const /m).slice(1)) {
        const [before] = story.split(/^  play:/m);
        if (before!.includes("spyOn(")) expect(before, `${file}: ${story.slice(0, 30)}`).toContain('tags: ["!design-system"]');
      }
    }
  });

  // The people and the homework in a story are made up, but the page is on the real platform.
  it.each(shown)("%s can't save anything, sign anyone out or need Storybook's stand-ins", (file) => {
    const risky = [...parts(file)].filter((part) => part.startsWith(".storybook/") || /\bfetch\(|@\/lib\/auth\/client|\bvitest\/browser\b/.test(readFileSync(part, "utf8")));
    expect(risky, "Leave this story out in components/docs/story-examples.tsx, or give the component what it calls as a prop").toEqual([]);
  });
});
