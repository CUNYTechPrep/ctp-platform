import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { BillingView } from "@/app/admin/tokens/billing/billing-view";
import { TokensFrame } from "@/app/admin/tokens/tokens-frame";
import type { CloudflareBill } from "@/lib/billing/cloudflare";
import { billingMonths, pickMonth } from "@/lib/billing/months";
import type { RouterUse } from "@/lib/billing/router";

const NOW = new Date("2027-03-16T12:00:00Z");
// Made up, all of it.
const CTP = { kind: "CTP" } as const;
const PARTNER = { kind: "PARTNER", person: { id: "pat", name: "Pat Rivers", handle: "pat@example.com", kind: "PARTNER" } } as const;
const CLOUDFLARE: CloudflareBill = { state: "ok", total: 18.4, currency: "USD", found: true, covers: { from: "2027-03-01", to: "2027-03-15" }, invoiceDay: 9 };
const ROUTER: Extract<RouterUse, { state: "ok" }> = {
  state: "ok",
  allBackends: true,
  nothingKept: false,
  backends: [
    { id: "anthropic:main", name: "Main Anthropic account", unit: "usd", owner: CTP, used: 61.65, calls: 1_600 },
    { id: "workers-ai", name: "Workers AI", unit: "usd", owner: CTP, used: 12.4, calls: 5_020 },
    { id: "elevenlabs", name: "ElevenLabs", unit: "credits", owner: CTP, used: 18_250, calls: 212 },
    { id: "anthropic:example", name: "Example Robotics", unit: "usd", owner: PARTNER, used: 30.5, calls: 810 },
  ],
  total: 92.15,
  calls: 2_410,
  failed: 12,
  sampled: 0,
  since: null,
  accounts: [
    { id: "anthropic:main", name: "Main Anthropic account", owner: CTP, cost: 61.65, calls: 1_600, models: [{ name: "Claude Code", cost: 50, calls: 900 }, { name: "Text", cost: 11.646, calls: 690 }, { name: "Summaries", cost: 0.004, calls: 10 }] },
    { id: "anthropic:example", name: "Example Robotics", owner: PARTNER, cost: 30.5, calls: 810, models: [{ name: "Claude Code", cost: 30.5, calls: 810 }] },
  ],
};

const meta = {
  title: "Pages/Tokens/Billing",
  component: BillingView,
  args: { month: pickMonth(undefined, NOW), months: billingMonths(NOW), cloudflare: CLOUDFLARE, router: ROUTER },
  parameters: { layout: "padded" },
} satisfies Meta<typeof BillingView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const ThisMonth: Story = {
  render: (args) => (
    <TokensFrame who={{ roles: ["STAFF"], staffRoles: [], extraPermissions: ["billing.view"] }} current="/admin/tokens/billing" title="Billing" description="What Workers AI costs, and what each model backend used.">
      <BillingView {...args} />
    </TokensFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This month so far: Mar 1, 2027 to Mar 16, 2027, in UTC.")).toBeVisible();
    // Without the partner's.
    await expect(canvas.getByText("$61.65", { selector: "dd" })).toBeVisible();
    const lines = within(canvas.getByRole("region", { name: "Use of each model backend" })).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell").map(({ textContent }) => textContent));
    await expect(lines).toEqual([["CTP", "1,600", "$61.65"], ["CTP", "5,020", "$12.40"], ["CTP", "212", "18,250 credits"], ["Pat Rivers, EPL partner", "810", "$30.50"]]);
    await expect(canvas.getByText(/Together counts it only there/)).toBeVisible();
    await expect(canvas.getByText("About $80.05")).toBeVisible();
    await expect(canvas.getByText(/Its invoices start on the 9th of a month/)).toBeVisible();
    await expect(canvas.getByText("Owner: Pat Rivers, EPL partner")).toBeVisible();
    await expect(canvas.getByText("less than $0.01")).toBeVisible();
    await expect(canvas.getByText(/a guess on the high side/)).toBeVisible();
    // Someone with only this permission has only this page in the menu.
    await expect(canvas.queryByRole("link", { name: "Keys" })).toBeNull();
  },
};

export const AMonthBefore: Story = {
  args: { month: pickMonth("2027-02", NOW), cloudflare: { ...CLOUDFLARE, covers: { from: "2027-02-09", to: "2027-02-28" } }, router: { ...ROUTER, since: "2027-02-12", sampled: 300 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "February 2027" })).toHaveAttribute("aria-current");
    await expect(canvas.getByText(/for Feb 9, 2027 to Feb 28, 2027, the days that/)).toBeVisible();
    await expect(canvas.getAllByText(/only from Feb 12, 2027 on/)).toHaveLength(2);
  },
};

/** The router started to keep numbers after that month. That isn't $0. */
export const BeforeTheRouterKeptNumbers: Story = {
  args: { month: pickMonth("2026-11", NOW), router: { ...ROUTER, backends: ROUTER.backends.map((backend) => ({ ...backend, used: null, calls: null })), accounts: [], total: 0, calls: 0, failed: 0, nothingKept: true, since: "2026-12-05" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = within(canvas.getByRole("region", { name: "Use of each model backend" }));
    await expect(table.getAllByText("Not known")).toHaveLength(8);
    await expect(canvas.getByText("Not known", { selector: "dd" })).toBeVisible();
    await expect(canvas.getByText("It takes both numbers")).toBeVisible();
    await expect(table.queryByText(/\$|credits/, { selector: "td:last-child" })).toBeNull();
  },
};

export const NotConnected: Story = {
  args: { cloudflare: { state: "off" }, router: { state: "off" } },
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
  args: { cloudflare: { state: "ok", total: 0, currency: "USD", found: false, covers: null, invoiceDay: null }, router: { state: "ok", backends: [], allBackends: false, nothingKept: false, accounts: [], total: 0, calls: 0, failed: 0, sampled: 0, since: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Cloudflare has no charges for these days in its report yet.")).toBeVisible();
    await expect(canvas.getByText("No call to Anthropic on these days.")).toBeVisible();
  },
};

/** Cloudflare has charges, and none of them has a name we know for Workers AI. */
export const NoWorkersAi: Story = {
  args: { cloudflare: { ...CLOUDFLARE, total: 0, found: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("None found")).toBeVisible();
    await expect(canvas.getByText(/We found no charges for Workers AI/)).toBeVisible();
    await expect(canvas.getByText("Without Workers AI")).toBeVisible();
  },
};
