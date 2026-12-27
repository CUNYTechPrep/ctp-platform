import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

import { storyCode } from "./code";

const HEAD = `import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { Box } from "./box";
import type { Item } from "@/lib/items";
`;
const from = (rest: string) => storyCode(HEAD + rest, "components/ctp/box.stories.tsx");

describe("storyCode", () => {
  it("writes the component with its props, without the test and what it needs", () => {
    const made = from(`const onSave = fn<() => void>();
const meta = { title: "CTP/Box", component: Box, args: { label: "Hi", big: true, onSave, note: undefined } } satisfies Meta<typeof Box>;
export const One: Story = { args: { label: 'Say "hi"', children: "Text" }, play: async () => { await expect(1).toBe(1); } };`);
    expect(made).toEqual({ One: `import { Box } from "@/components/ctp/box";\n\n<Box label={'Say "hi"'} big onSave={() => {}}>Text</Box>` });
  });

  it("brings the data along, and says what to pass in when it's long", () => {
    const made = from(`const first: Item = { id: 1 };
const many: Item[] = [\n${"  first,\n".repeat(20)}];
const meta = { component: Box };
export const Short: Story = { args: { items: [first] } };
export const Long: Story = { args: { items: many } };`);
    expect(made.Short).toBe(`import { Box } from "@/components/ctp/box";\nimport type { Item } from "@/lib/items";\n\nconst first: Item = { id: 1 };\n\n<Box items={[first]} />`);
    expect(made.Long).toContain("declare const many: Item[]; // Pass in your own");
    expect(made.Long).not.toContain("const first");
  });

  it("puts the arguments into a story's own render", () => {
    const made = from(`const meta = { component: Box, args: { label: "Hi", value: "a" }, render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <Box {...args} value={value} onChange={setValue} />;
  } };
export const One: Story = {};`);
    expect(made.One).toContain(`export function Example() {\n  const [value, setValue] = useState("a");\n  return <Box label="Hi" value={value} onChange={setValue} />;\n}`);
  });

  it("leaves out what only plays back a reply, and stories that are only tests", () => {
    const made = from(`const asked = fn<(text: string) => void>();
const playback = () => () => asked("x");
const meta = { component: Box };
export const One: Story = { args: { label: "Hi", ask: playback() } };
export const Two: Story = { tags: ["!design-system"] };`);
    expect(made).toEqual({ One: `import { Box } from "@/components/ctp/box";\n\n<Box label="Hi" />` });
  });
});

describe("the code of every example on the design system pages", () => {
  const left = [...readFileSync("components/dev-help/story-examples.tsx", "utf8").matchAll(/"!\/(components\/[^"]+)"/g)].map((match) => match[1]!);
  const files = ["ui", "ctp", "homework"].flatMap((folder) => readdirSync(`components/${folder}`).map((file) => `components/${folder}/${file}`)).filter((file) => file.endsWith(".stories.tsx") && !left.includes(file));

  it.each(files)("%s is code that someone can use", (file) => {
    const text = readFileSync(file, "utf8");
    const made = storyCode(text, file);
    const shown = text.split(/^export const /m).slice(1).filter((story) => !story.split(/^  play:/m)[0]!.includes('"!design-system"')).map((story) => /^\w+/.exec(story)![0]);
    expect(Object.keys(made)).toEqual(shown);
    for (const [name, code] of Object.entries(made)) {
      const { diagnostics = [] } = ts.transpileModule(code, { reportDiagnostics: true, fileName: "example.tsx", compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ESNext } });
      expect(diagnostics.map(({ messageText }) => messageText), name).toEqual([]);
      // Nothing from a test, and no data without a type to go by. If this fails, give the story's data a type.
      expect(code, name).not.toMatch(/storybook|lib\/stories|\bfn[(<]|\bplayback\b|: any;/);
      expect(code.split("\n").length, name).toBeLessThan(90);
    }
  });
});
