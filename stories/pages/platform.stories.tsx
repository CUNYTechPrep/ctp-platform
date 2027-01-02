import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PlatformFrame } from "@/app/platform/platform-frame";
import { PlatformView, type Group } from "@/app/platform/platform-view";
import { ABOUT_SPEEDS, speeds } from "@/lib/platform/feature";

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
  args: { groups: GROUPS, worker: null, cloudflare: true },
  parameters: { layout: "padded" },
  render: (args) => (
    <PlatformFrame views={[{ slug: "events", name: "Events" }]} slug={null} title="Platform" description="What's failing, what's slow and what's being used." days={7}>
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

/** On a deployed site. The names go to Cloudflare, and the page says once what that takes. */
export const Deployed: Story = {
  args: {
    worker: "ctp-platform-staging",
    cloudflare: false,
    groups: [{ title: "What's slow", cards: [{ title: "Slowest pages on the server (P95)", about: ABOUT_SPEEDS, result: { state: "ok", sample: false, value: speeds([{ route: "/homework/week/[week]/[slug]", kind: "page", count: 210, middle: 230, slow: 1890 }, { route: "/me", kind: "page", count: 480, middle: 120, slow: 640 }]) } }] }],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("table", { name: "Slowest pages on the server (P95)" }));
    // Said once, over the times.
    await expect(table.getAllByRole("columnheader").map(({ textContent }) => textContent)).toEqual(["Page", "Slow (P95)", "Usual (P50)"]);
    await expect(table.getAllByRole("cell").map(({ textContent }) => textContent)).toEqual(["1.9 s", "230 ms", "640 ms", "120 ms"]);
    await expect(canvas.getByRole("link", { name: /^\/homework\/week\/\[week\]\/\[slug\] in Cloudflare's logs/ })).toBeVisible();
    await expect(canvas.getByText(/You need a Cloudflare sign-in/)).toBeVisible();
  },
};

/** What a fellow gets without a connection: no way to the admin pages or to Cloudflare. */
export const NotConnected: Story = {
  args: { cloudflare: false, groups: [{ title: "What's slow", cards: [{ title: "Slowest pages", result: { state: "off" } }] }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Not connected to Cloudflare here.")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /admin|Cloudflare/ })).toBeNull();
    await expect(canvas.queryByText(/^Some of this is sample data/)).toBeNull();
  },
};
