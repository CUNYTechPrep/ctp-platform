import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { AskToDraw } from "@/components/homework/describe-drawing";
import { DiagramEditor } from "@/components/homework/diagram-editor";
import type { Diagram } from "@/lib/homework/diagram";

const onDescribe = fn<AskToDraw>();
const onChange = fn<(diagram: Diagram) => void>();
const people: Diagram = { nodes: [{ id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name"] } }], edges: [] };
const drawn = {
  changes: [
    { do: "add_table" as const, table: "pets", columns: ["id", "name"], to: "", label: "" },
    { do: "add_arrow" as const, table: "pets", columns: [], to: "people", label: "" },
  ],
  leftOut: false,
};
const BOX = "What to draw";

/** Describing a drawing, inside the editor it changes. */
const meta = {
  title: "Homework/DescribeDrawing",
  component: DiagramEditor,
  args: { initial: people, kinds: ["table"], label: "Your diagram", onChange, onDescribe },
  beforeEach: () => {
    onChange.mockReset();
    onDescribe.mockReset();
    onDescribe.mockResolvedValue(drawn);
  },
} satisfies Meta<typeof DiagramEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

async function describeIt(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.type(canvas.getByLabelText(BOX), "pets with id and name, and an arrow from pets to people");
  await userEvent.click(canvas.getByRole("button", { name: "Draw it" }));
  return canvas;
}

/** Nothing changes until they say so, and Undo takes it back. */
export const DescribeUseAndUndo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText("Add the table pets: id, name")).toBeVisible();
    await expect(onDescribe).toHaveBeenCalledWith("pets with id and name, and an arrow from pets to people", people, []);
    await expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject({ nodes: [{ id: "people" }, { id: "pets" }], edges: [{ source: "pets", target: "people" }] }));
    await expect(canvas.getByLabelText(BOX)).toHaveValue("");
    await userEvent.click(await canvas.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toEqual(people));
    await expect(canvas.queryByRole("button", { name: "Undo" })).toBeNull();
    // The log keeps what was asked, and what became of it.
    await expect(within(canvas.getByRole("log")).getByText("Undone.")).toBeVisible();
  },
};

/** The next message goes with the ones before it, and takes the place of a change they didn't use. */
export const SayingItBetter: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await canvas.findByRole("button", { name: "Use this" });
    await userEvent.type(canvas.getByLabelText(BOX), "call it animals{Enter}");
    await waitFor(() => expect(onDescribe).toHaveBeenLastCalledWith("call it animals", people, [{ text: "pets with id and name, and an arrow from pets to people", used: false }]));
    await expect(await canvas.findByText("Not used.")).toBeVisible();
    await waitFor(() => expect(canvas.getAllByRole("button", { name: "Use this" })).toHaveLength(1));
  },
};

/** Undo would take their own change away too, so it goes. */
export const NoUndoAfterAChangeByHand: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Use this" }));
    await expect(await canvas.findByRole("button", { name: "Undo" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove people" }));
    await waitFor(() => expect(canvas.queryByRole("button", { name: "Undo" })).toBeNull());
  },
};

export const LookingItOver: Story = {
  beforeEach: () => {
    onDescribe.mockResolvedValue({ ...drawn, leftOut: true });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/you didn't say, so it's left out/)).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelectorAll(".ctp-diagram--view .react-flow__edge-path")).toHaveLength(1));
  },
};

export const NotUsed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Don't use it" }));
    await expect(canvas.queryByRole("button", { name: "Use this" })).toBeNull();
    await expect(canvas.getByText("Not used.")).toBeVisible();
    await expect(onChange).not.toHaveBeenCalled();
  },
};

/** Deciding what to draw is the exercise. */
export const AskedWhatToDraw: Story = {
  beforeEach: () => {
    onDescribe.mockResolvedValue({ changes: [], leftOut: false });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/which ones you need is your part/)).toBeVisible();
  },
};

export const Out: Story = {
  beforeEach: () => {
    onDescribe.mockResolvedValue({ problem: "This can't draw right now. Try again in a minute, or use the forms." });
  },
  play: async ({ canvasElement }) => {
    const canvas = await describeIt(canvasElement);
    await expect(await canvas.findByText(/use the forms/)).toBeVisible();
  },
};
