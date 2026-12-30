import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { docsComponents } from "@/components/docs/docs-text";

const { p: P, code: Code, pre: Pre, table: Table, th: Th, td: Td } = docsComponents;
const Page = ({ columns }: { columns: string[] }) => (
  <>
    <P>Type <Code>sample-maker/a-model-with-a-very-long-name-that-has-no-spaces-in-it</Code> in your tool.</P>
    <Pre><Code>prompt is too long: 2345 tokens &gt; 2000 maximum, so nothing was sent</Code></Pre>
    <Table>
      <thead><tr>{columns.map((name) => <Th key={name}>{name}</Th>)}</tr></thead>
      <tbody><tr>{columns.map((name) => <Td key={name}>What it says for {name.toLowerCase()}</Td>)}</tr></tbody>
    </Table>
  </>
);

const meta = { title: "Docs/Text", component: Page, args: { columns: ["Week", "Badge", "What for", "Who gives it"] }, decorators: [(Story) => <div data-testid="screen" className="w-[342px]"><Story /></div>] } satisfies Meta<typeof Page>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Wide code and tables scroll in their own frame, and the page doesn't. */
export const OnAPhone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Code", "Table"]) {
      const frame = await canvas.findByRole("region", { name });
      await expect(frame).toHaveAttribute("tabindex", "0");
      await expect(frame.scrollWidth).toBeGreaterThan(frame.clientWidth);
    }
    const screen = canvas.getByTestId("screen");
    await expect(screen.scrollWidth).toBeLessThanOrEqual(screen.clientWidth);
  },
};

/** One that fits is no stop for the keyboard. */
export const ATableThatFits: Story = {
  tags: ["!design-system"],
  args: { columns: ["Week", "Badge"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("region", { name: "Code" })).toBeVisible());
    await expect(canvas.queryByRole("region", { name: "Table" })).toBeNull();
    await expect(getComputedStyle(canvas.getByRole("cell", { name: "What it says for week" })).paddingLeft).toBe("12px");
  },
};
