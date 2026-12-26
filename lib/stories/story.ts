// Turns a story file into examples to show, without Storybook. The design system
// page uses it. Tests (`play`) are left out; they run in `pnpm test:stories`.

import { createElement, type ComponentType, type ReactNode } from "react";

type Args = Record<string, unknown>;
type Before = () => unknown;
type Decorator = (Story: ComponentType, context: { args: Args }) => ReactNode;
type Parts = {
  args?: Args;
  render?: (args: Args, context: { args: Args }) => ReactNode;
  decorators?: Decorator | Decorator[];
  beforeEach?: Before | Before[];
  name?: string;
  tags?: string[];
  parameters?: { about?: string };
};
export type StoryFile = { default: Parts & { component?: ComponentType<Args> }; __namedExportsOrder?: string[]; /** By the name of the story (scripts/stories/code.ts). */ __code?: Record<string, string> } & Record<string, unknown>;

export type Example = {
  /** The name of the export. */
  id: string;
  name: string;
  /** What to try, and what is played back. */
  about?: string;
  /** How to write it on a page. */
  code?: string;
  Show: ComponentType;
  /** Sets up what the story needs, and gives back how to clean up. */
  prepare: () => () => void;
};

const list = <T,>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** "DescribeUseAndUndo" and "describe-use-and-undo" to "Describe use and undo". */
export function inWords(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").replaceAll("-", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Every story in the file, in the order it's written in. One with the tag "!design-system" is only a test. */
export function examplesFrom({ default: meta, __namedExportsOrder, __code, ...rest }: StoryFile): Example[] {
  return (__namedExportsOrder ?? Object.keys(rest)).flatMap((id) => {
    const value = rest[id];
    if (typeof value !== "object" || value === null) return [];
    const story = value as Parts;
    if (story.tags?.includes("!design-system")) return [];
    const args = { ...meta.args, ...story.args };
    const render = story.render ?? meta.render ?? ((given: Args) => (meta.component ? createElement(meta.component, given) : null));
    let Show: ComponentType = () => render(args, { args });
    // The story's own wrappers are closest to it, like in Storybook.
    for (const decorate of [...list(story.decorators), ...list(meta.decorators)]) {
      const Inner: ComponentType = Show;
      Show = () => decorate(Inner, { args });
    }
    const prepare = () => {
      const after = [...list(meta.beforeEach), ...list(story.beforeEach)].map((before) => before());
      return () => after.forEach((clean) => typeof clean === "function" && clean());
    };
    return [{ id, name: story.name ?? inWords(id), ...(story.parameters?.about ? { about: story.parameters.about } : {}), ...(__code?.[id] ? { code: __code[id] } : {}), Show, prepare }];
  });
}

/** Stories that set something up share it with the others in their file, and long lists are long. Both are shown one at a time. */
export const oneAtATime = (file: StoryFile, examples: readonly Example[]) =>
  examples.length > 5 || [file.default, ...Object.values(file)].some((value) => typeof value === "object" && value !== null && "beforeEach" in value);
