import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const meta = {
  title: "UI/Table",
  component: Table,
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Person</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>ada@example.org</TableCell>
            <TableCell>Fellow</TableCell>
            <TableCell>Pending</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>@octocat</TableCell>
            <TableCell>Staff</TableCell>
            <TableCell>Accepted</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  ),
};

/** Wider than the box it's in, as on a phone. The box scrolls, and the keyboard can get to it. */
export const WideInABox: Story = {
  render: () => (
    <div className="w-64 overflow-x-auto rounded-lg border border-border" role="region" aria-label="Words used" tabIndex={0}>
      <Table>
        <TableHeader>
          <TableRow>
            {["Person", "Interviewer", "Hints", "Feedback", "Coding help"].map((name) => <TableHead key={name} className="min-w-32">{name}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            {["Maya Okafor", "1,200", "300", "80", "9,000"].map((value) => <TableCell key={value}>{value}</TableCell>)}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("region", { name: "Words used" });
    const around = within(box).getByRole("table").parentElement!;
    await expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
    await expect(getComputedStyle(around).overflowX).toBe("visible");
  },
};
