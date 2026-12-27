import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { OverviewView } from "@/app/admin/tokens/overview-view";
import { TokensFrame } from "@/app/admin/tokens/tokens-frame";
import type { RouterDayRow } from "@/lib/ai/router-usage";
import { EVERY_STAFF_ACCESS } from "@/lib/permissions";

const MODELS = ["code", "generate", "summarize", "vision", "translate", "embed", "classify"];
const row = (day: number, model: string, tokensIn: number): RouterDayRow => ({ day: `2027-03-${String(day).padStart(2, "0")}`, model, used: { requests: 4, tokensIn, tokensOut: tokensIn / 10, tokensCached: tokensIn / 2, tokensStored: null, cachedOf: tokensIn, people: 0 } });

const meta = {
  title: "Pages/Tokens/Overview",
  component: OverviewView,
  args: {
    period: 7,
    now: new Date("2027-03-16T12:00:00Z"),
    people: [{ id: "maya", name: "Maya Okafor", handle: "example-maya", as: "Fellow", keys: ["1", "3"], mine: true }],
    usage: { state: "ok", rows: [10, 11, 12, 13, 15, 16].flatMap((day) => MODELS.slice(0, 1 + (day % 7)).map((model, index) => row(day, model, (day * 1_000) / (index + 1)))) },
    use: {
      state: "ok",
      keys: [{ id: "1", name: "code-1", used: 8.4, limit: 10 }, { id: "2", name: "code-2", used: 1, limit: 10 }, { id: "4", name: "code-4", used: 10, limit: 10, state: "paused" }],
      models: [{ id: "3", name: "models-3", parts: [{ name: "image", used: 3, limit: 3, unit: "usd", period: "month" }, { name: "generate", used: 0.2, limit: 5, unit: "usd", period: "month" }] }],
    },
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof OverviewView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Everything: Story = {
  render: (args) => (
    <TokensFrame who={{ roles: ["STAFF"], ...EVERY_STAFF_ACCESS }} current="/admin/tokens" title="Tokens" description="What the models used, and the keys close to a limit.">
      <OverviewView {...args} />
    </TokensFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The fullest first, and nothing about a key that's paused.
    await expect(within(canvas.getByRole("list", { name: "Keys close to a limit" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Maya OkaforKey models-3 Used upMaking images: $3.00 of $3.00 a month", "Maya OkaforKey code-1 Close to running outClaude Code: $8.40 of $10.00 a month"]);
    await expect(canvas.getByText("50%")).toBeVisible();
    await expect(canvas.getAllByText("Other models")[0]).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See every key" })).toHaveAttribute("href", "/admin/tokens/keys");
  },
};

export const NothingUsed: Story = {
  args: { usage: { state: "ok", rows: [] }, use: { state: "ok", keys: [], models: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No key used any tokens in the last 7 days.")).toBeVisible();
    await expect(within(canvasElement).getByText("No key is close to a limit.")).toBeVisible();
  },
};

/** No answer is never a zero. */
export const RouterDown: Story = {
  args: { usage: { state: "unavailable" }, use: { state: "unavailable" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText(/didn't answer/)).toHaveLength(2);
    await expect(canvasElement).not.toHaveTextContent("$");
  },
};

/** The staff of one track get everyone's total, and only their own track's keys by name. */
export const OneTrack: Story = {
  args: { seen: { state: "ok", keys: [], models: [] }, all: false, called: "your track's keys", people: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("None of your track's keys is close to a limit.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See your track's keys" })).toHaveAttribute("href", "/admin/tokens/keys");
    await expect(canvas.getByText(/for all keys$/)).toBeVisible();
  },
};
