import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { AppMap } from "@/components/homework/app-map";
import type { Diagram } from "@/lib/homework/diagram";

const map: Diagram = {
  nodes: [
    { id: "guests", position: { x: 0, y: 100 }, data: { label: "Guest list", kind: "store" } },
    { id: "api", position: { x: 200, y: 100 }, data: { label: "Party API", kind: "box" } },
    { id: "picker", position: { x: 400, y: 100 }, data: { label: "Name picker", kind: "box", youAreHere: true } },
    { id: "printer", position: { x: 400, y: 0 }, data: { label: "Tag printer", kind: "box", alreadyWritten: true } },
  ],
  edges: [
    { id: "1", source: "guests", target: "api" },
    { id: "2", source: "api", target: "picker", bothWays: true },
    { id: "3", source: "picker", target: "printer" },
  ],
};

const meta = {
  title: "Homework/AppMap",
  component: AppMap,
  args: { map },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AppMap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    // Screen readers get the list, and the drawing is hidden from them.
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You are here: Name picker.")).toBeInTheDocument();
    await expect(canvas.getByText("Party API and Name picker, both ways")).toBeInTheDocument();
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(3));
  },
};

/** Tables show their columns, and a map this wide still fits. */
export const Tables: Story = {
  args: {
    map: {
      nodes: [
        { id: "guests", position: { x: 0, y: 0 }, data: { label: "guests", kind: "table", columns: ["id", "name"] } },
        { id: "parties", position: { x: 1200, y: 0 }, data: { label: "parties", kind: "table", columns: ["id", "starts_at"], youAreHere: true } },
        { id: "printer", position: { x: 2400, y: 0 }, data: { label: "Tag printer", kind: "box" } },
      ],
      edges: [
        { id: "1", source: "guests", target: "parties" },
        { id: "2", source: "parties", target: "printer" },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(2));
    const drawing = canvasElement.querySelector(".ctp-diagram")!;
    await expect(drawing).toHaveTextContent("starts_at");
    const frame = drawing.getBoundingClientRect();
    for (const box of drawing.querySelectorAll("[data-slot=diagram-node]")) {
      const { left, right } = box.getBoundingClientRect();
      await expect(left >= frame.left && right <= frame.right).toBe(true);
    }
  },
};

export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
};
