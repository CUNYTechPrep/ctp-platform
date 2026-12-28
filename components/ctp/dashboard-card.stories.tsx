import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { DashboardCard, DashboardCards } from "@/components/ctp/dashboard-card";

const meta = { title: "CTP/DashboardCard", component: DashboardCard, args: { title: "Sign-ups", about: "Since Monday.", result: { state: "ok", sample: false, value: { kind: "number", value: "128", note: "12 more than last week" } } } } satisfies Meta<typeof DashboardCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OneNumber: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("128")).toBeVisible();
    await expect(canvas.queryByText("Sample data")).toBeNull();
  },
};

export const AListWithSampleData: Story = {
  args: { title: "Most opened", about: undefined, result: { state: "ok", sample: true, value: { kind: "list", empty: "Nothing yet.", rows: [{ name: "/events/[id]/people/who/are/coming", value: "1,204" }, { name: "/events", value: "310", note: "Usually 90 ms" }] } } },
  parameters: { about: "Made-up numbers always say so." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Sample data")).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
  },
};

/** One that fails leaves the others alone. */
export const SomeDoNotLoad: Story = {
  render: () => (
    <DashboardCards
      cards={[
        { title: "RSVPs each day", result: { state: "ok", sample: false, value: { kind: "days", parts: [{ id: "yes", name: "Coming" }, { id: "no", name: "Not coming" }], days: [{ day: "2027-03-01", values: { yes: 12, no: 3 } }, { day: "2027-03-02", values: { yes: 20, no: 1 } }] } } },
        { title: "Check-ins", result: { state: "failed" } },
        { title: "Slowest pages", result: { state: "off" } },
      ]}
    />
  ),
  parameters: { about: "A card that can't load says why, and the others stay." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This couldn't load. The log says why.")).toBeVisible();
    await expect(canvas.getByText("Not connected to Cloudflare here.")).toBeVisible();
    await expect(canvas.getAllByRole("listitem")).toHaveLength(2);
  },
};
