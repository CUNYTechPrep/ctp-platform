import { createElement, type ComponentType, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { storyOrder } from "../../scripts/stories/plugin";
import { examplesFrom, inWords, oneAtATime, type StoryFile } from "./story";
import { fn } from "./test-stand-in";

const Box = ({ label, size }: { label?: string; size?: string }) => createElement("b", { className: size }, label);
const inside = (tag: string) => (Story: ComponentType): ReactNode => createElement(tag, null, createElement(Story));
const file = (rest: Record<string, unknown>, meta = {}) => ({ default: { component: Box, args: { label: "Hi", size: "big" }, ...meta }, ...rest }) as StoryFile;
const html = (made: StoryFile) => examplesFrom(made).map(({ Show }) => renderToStaticMarkup(createElement(Show)));

describe("examplesFrom", () => {
  it("puts the story's arguments over the file's", () => {
    expect(html(file({ Default: {}, Small: { args: { size: "small" } } }))).toEqual(['<b class="big">Hi</b>', '<b class="small">Hi</b>']);
  });

  it("uses the story's own render, then the file's, and wraps from the inside out", () => {
    const own = { render: () => "own", decorators: [inside("i")] };
    expect(html(file({ Own: own, Theirs: {} }, { render: () => "file", decorators: inside("p") }))).toEqual(["<p><i>own</i></p>", "<p>file</p>"]);
  });

  it("names each one, and skips what isn't a story", () => {
    expect(examplesFrom(file({ WithTheTA: {}, Named: { name: "Another" }, helper: () => null })).map(({ name }) => name)).toEqual(["With the ta", "Another"]);
    expect(inWords("diagram-editor")).toBe("Diagram editor");
  });

  it("keeps the order they're written in, and leaves out what is only a test", () => {
    const code = 'export default meta;\nexport const Zebra: Story = {};\nexport const Ant: Story = {};\nconst Bee: Story = {};\n';
    const made = { ...file({ Ant: {}, Bat: { tags: ["!design-system"] }, Zebra: {} }), __namedExportsOrder: [...storyOrder(code), "Bat"] };
    expect(examplesFrom(made).map(({ id }) => id)).toEqual(["Zebra", "Ant"]);
  });

  it("sets up the file, then the story, and cleans up after both", () => {
    const did: string[] = [];
    const step = (name: string) => () => (did.push(name), () => did.push(`${name} again`));
    const made = file({ One: { beforeEach: step("story") } }, { beforeEach: step("file") });
    examplesFrom(made)[0]!.prepare()();
    expect(did).toEqual(["file", "story", "file again", "story again"]);
    expect(oneAtATime(made, examplesFrom(made))).toBe(true);
    expect(oneAtATime(file({ One: {} }), examplesFrom(file({ One: {} })))).toBe(false);
  });
});

describe("the stand-in for storybook/test", () => {
  it("has actions that answer what they're told to", async () => {
    const ask = fn(() => "first");
    expect(ask()).toBe("first");
    ask.mockResolvedValue("later");
    await expect(ask("a")).resolves.toBe("later");
    expect(ask.mock.lastCall).toEqual(["a"]);
    ask.mockReset();
    expect([ask.mock.calls.length, ask()]).toEqual([0, "first"]);
  });
});
