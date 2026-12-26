import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { RouterUsageView } from "@/app/admin/tokens/router-usage-view";
import type { RouterUsageRow } from "@/lib/ai/router-usage";

const row = (keyId: string, model: string, tokensIn: number, tokensCached: number | null, tokensStored: number | null): RouterUsageRow => ({ keyId, keyName: `key-${keyId}`, model, used: { requests: 30, tokensIn, tokensOut: tokensIn / 10, tokensCached, tokensStored, cachedOf: tokensCached === null ? 0 : tokensIn, people: 0 } });
const person = (id: string, name: string, ...keys: string[]) => ({ id, name, handle: id, as: "Fellow" as const, keys });

const meta = {
  title: "Pages/RouterUsage",
  component: RouterUsageView,
  args: {
    period: 30,
    people: [person("maya", "Maya Okafor", "one", "two"), person("sam", "Sam Rivera", "three")],
    usage: { state: "ok", more: false, rows: [row("one", "code", 200_000, 150_000, null), row("two", "generate", 100_000, 0, 20_000), row("three", "generate", 50_000, null, null), row("four", "summarize", 10_000, null, null)] },
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof RouterUsageView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const EveryKey: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = (table: string, name: RegExp) => within(canvas.getByRole("region", { name: table })).getByRole("row", { name });
    // The share is of the prompts that came with a count: 150,000 of 300,000.
    await expect(line("Tokens for all keys together", /All keys/)).toHaveTextContent("150,000 (50%)");
    await expect(line("Tokens for each model", /code/)).toHaveTextContent("150,000 (75%)Not reported");
    // Nothing cached and not reported are two things.
    await expect(line("Tokens for each model", /generate/)).toHaveTextContent("0 (0%)20,000");
    await expect(line("Tokens for each person's keys", /Sam Rivera/)).toHaveTextContent("Not reportedNot reported");
    await expect(line("Tokens for each person's keys", /Not linked to anyone/)).toBeVisible();
    await userEvent.click(canvas.getByText("Show each key"));
    await expect(line("Tokens for each key", /key-two/)).toHaveTextContent("Maya Okafor");
  },
};

export const NothingUsed: Story = {
  args: { usage: { state: "ok", more: false, rows: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No key used any tokens in the last 30 days.")).toBeVisible();
  },
};

export const RouterDown: Story = {
  args: { usage: { state: "unavailable" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/didn't answer/)).toBeVisible();
  },
};
