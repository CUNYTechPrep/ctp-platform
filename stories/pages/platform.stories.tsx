import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PlatformFrame } from "@/app/platform/platform-frame";
import { PlatformView, type Group } from "@/app/platform/platform-view";

// Made up, all of it.
const GROUPS: Group[] = [
  {
    title: "What's failing",
    cards: [
      { title: "Failed requests", result: { state: "ok", sample: true, value: { kind: "number", value: "31", note: "0.3% of 11,204" } } },
      { title: "Problems in the log", result: { state: "ok", sample: true, value: { kind: "list", empty: "No problems.", rows: [{ name: "router.chat.no_answer", note: "classroom router: no answer to use", value: "17" }] } } },
    ],
  },
  { title: "Events", href: "/platform/events", cards: [{ title: "RSVPs", result: { state: "ok", sample: false, value: { kind: "number", value: "48" } } }] },
];

const meta = {
  title: "Pages/Platform",
  component: PlatformView,
  args: { groups: GROUPS, cloudflare: true },
  parameters: { layout: "padded" },
  render: (args) => (
    <PlatformFrame views={[{ slug: "events", name: "Events" }]} slug={null} title="Platform" description="What's failing, what's slow and what's being used." days={7} admin={args.cloudflare}>
      <PlatformView {...args} />
    </PlatformFrame>
  ),
} satisfies Meta<typeof PlatformView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const WithSampleData: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Some of this is sample data/)).toBeVisible();
    await expect(canvas.getAllByText("Sample data")).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: "Open the events view" })).toHaveAttribute("href", "/platform/events");
    await expect(canvas.getByRole("link", { name: "30 days" })).toHaveAttribute("href", "/platform?days=30");
  },
};

/** What a fellow gets: no way to the admin pages or to Cloudflare. */
export const NotConnected: Story = {
  args: { cloudflare: false, groups: [{ title: "What's slow", cards: [{ title: "Slowest pages", result: { state: "off" } }] }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not connected to Cloudflare here.")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /admin|Cloudflare/ })).toBeNull();
    await expect(canvas.queryByText(/^Some of this is sample data/)).toBeNull();
  },
};
