import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { SolutionBox } from "@/components/homework/solution-box";

const TYPESCRIPT = "function longestName(names: string[]): string | null {\n  let longest: string | null = null;\n  for (const name of names) {\n    if (longest === null || name.length > longest.length) longest = name;\n  }\n  return longest;\n}";
const PYTHON = "def longest_name(names):\n    longest = None\n    for name in names:\n        if longest is None or len(name) > len(longest):\n            longest = name\n    return longest";

const meta = {
  title: "Homework/SolutionBox",
  component: SolutionBox,
  args: { solution: { typescript: TYPESCRIPT, python: PYTHON, notes: "## What to look for\n\nThe comparison has to be **more than**, or a tie goes to the last name.\n\n- It looks at each name once" } },
} satisfies Meta<typeof SolutionBox>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Closed at first. Then a tab for each language, and the notes. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/close it before you share/)).not.toBeVisible();
    await userEvent.click(canvas.getByText("Solution"));
    await expect(canvas.getByRole("region", { name: "Solution in TypeScript" })).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Python" }));
    await expect(await canvas.findByRole("region", { name: "Solution in Python" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "What to look for" })).toBeVisible();
  },
};

/** Beside Python work it starts with Python. */
export const NextToPython: Story = {
  args: { language: "python" },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByText("Solution"));
    await expect(within(canvasElement).getByRole("tab", { name: "Python" })).toHaveAttribute("aria-selected", "true");
  },
};

/** A writing exercise has only notes. */
export const OnlyNotes: Story = {
  args: { solution: { typescript: null, python: null, notes: "Two people can press **Hold** at the same moment, so someone has to be first." } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByText("Solution"));
    await expect(within(canvasElement).queryByRole("tab")).toBeNull();
    await expect(within(canvasElement).getByText(/someone has to be first/)).toBeVisible();
  },
};

export const NoneYet: Story = { args: { solution: null } };
