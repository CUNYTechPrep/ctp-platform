import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { BillingView } from "@/app/admin/tokens/billing/billing-view";
import { TokensFrame } from "@/app/admin/tokens/tokens-frame";
import type { AnthropicUse } from "@/lib/billing/anthropic";
import type { CloudflareBill } from "@/lib/billing/cloudflare";
import { billingMonths, pickMonth } from "@/lib/billing/months";

const NOW = new Date("2027-03-16T12:00:00Z");
// Made up, all of it.
const CLOUDFLARE: CloudflareBill = { state: "ok", total: 18.4, currency: "USD", services: [{ name: "Workers AI", cost: 11.9 }, { name: "Images", cost: 6.5 }, { name: "Workers Standard", cost: 0 }], covers: { from: "2027-03-01", to: "2027-03-15" }, invoiceDay: 9 };
const ANTHROPIC: AnthropicUse = {
  state: "ok",
  total: 92.15,
  calls: 2_410,
  failed: 12,
  sampled: 0,
  since: null,
  accounts: [
    { id: "anthropic:main", name: "Main Claude account", partner: false, cost: 61.65, calls: 1_600, models: [{ name: "Claude Code", cost: 50, calls: 900 }, { name: "Text", cost: 11.646, calls: 690 }, { name: "Summaries", cost: 0.004, calls: 10 }] },
    { id: "anthropic:example", name: "Example Robotics", partner: true, cost: 30.5, calls: 810, models: [{ name: "Claude Code", cost: 30.5, calls: 810 }] },
  ],
};

const meta = {
  title: "Pages/Tokens/Billing",
  component: BillingView,
  args: { month: pickMonth(undefined, NOW), months: billingMonths(NOW), cloudflare: CLOUDFLARE, anthropic: ANTHROPIC },
  parameters: { layout: "padded" },
} satisfies Meta<typeof BillingView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ThisMonth: Story = {
  render: (args) => (
    <TokensFrame who={{ roles: ["STAFF"], staffRoles: [], extraPermissions: ["billing.view"] }} current="/admin/tokens/billing" title="Billing" description="What Cloudflare bills, and what the calls to Anthropic cost.">
      <BillingView {...args} />
    </TokensFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This month so far: Mar 1, 2027 to Mar 16, 2027, in UTC.")).toBeVisible();
    // Without what the partner pays.
    await expect(canvas.getByText("$61.65", { selector: "dd" })).toBeVisible();
    await expect(canvas.getByText("About $80.05")).toBeVisible();
    await expect(canvas.getByText(/Its invoices start on the 9th of a month/)).toBeVisible();
    await expect(canvas.getByText("An EPL partner pays for this one.")).toBeVisible();
    await expect(canvas.getByText("less than $0.01")).toBeVisible();
    await expect(canvas.getByText(/a guess on the high side/)).toBeVisible();
    // Someone with only this permission has only this page in the menu.
    await expect(canvas.queryByRole("link", { name: "Keys" })).toBeNull();
  },
};

export const AMonthBefore: Story = {
  args: { month: pickMonth("2027-02", NOW), cloudflare: { ...CLOUDFLARE, covers: { from: "2027-02-09", to: "2027-02-28" } }, anthropic: { ...ANTHROPIC, since: "2027-02-12", sampled: 300 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "February 2027" })).toHaveAttribute("aria-current");
    await expect(canvas.getByText(/covers Feb 9, 2027 to Feb 28, 2027/)).toBeVisible();
    await expect(canvas.getByText(/only from Feb 12, 2027 on/)).toBeVisible();
  },
};

export const NotConnected: Story = {
  args: { cloudflare: { state: "off" }, anthropic: { state: "off" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Not connected")).toHaveLength(2);
    await expect(canvas.queryByText(/\$/)).toBeNull();
  },
};

export const OneDidNotAnswer: Story = {
  args: { cloudflare: { state: "unavailable" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Cloudflare didn't answer/)).toBeVisible();
    await expect(canvas.getByText("It takes both numbers")).toBeVisible();
  },
};

export const NothingYet: Story = {
  args: { cloudflare: { state: "ok", total: 0, currency: "USD", services: [], covers: null, invoiceDay: null }, anthropic: { state: "ok", accounts: [], total: 0, calls: 0, failed: 0, sampled: 0, since: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Cloudflare has no charges for these days in its report yet.")).toBeVisible();
    await expect(canvas.getByText("No call to Anthropic on these days.")).toBeVisible();
  },
};
