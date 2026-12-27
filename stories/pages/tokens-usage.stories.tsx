import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { TokensFrame } from "@/app/admin/tokens/tokens-frame";
import { UsageView } from "@/app/admin/tokens/usage-view";
import type { RouterUsageRow } from "@/lib/ai/router-usage";
import { toUsageFilters } from "@/lib/ai/usage-table";
import { EVERY_STAFF_ACCESS } from "@/lib/permissions";

const row = (keyId: string, model: string, tokensIn: number, tokensCached: number | null, tokensStored: number | null): RouterUsageRow => ({ keyId, keyName: `key-${keyId}`, model, used: { requests: 30, tokensIn, tokensOut: tokensIn / 10, tokensCached, tokensStored, cachedOf: tokensCached === null ? 0 : tokensIn, people: 0 } });
const person = (id: string, name: string, ...keys: string[]) => ({ id, name, handle: id, as: "Fellow" as const, keys, mine: true });
const names = (table: HTMLElement) => within(table).getAllByRole("rowheader").map(({ textContent }) => textContent);

const meta = {
  title: "Pages/Tokens/Usage",
  component: UsageView,
  args: {
    filters: toUsageFilters({}),
    people: [person("maya", "Maya Okafor", "one", "two"), person("sam", "Sam Rivera", "three")],
    usage: { state: "ok", more: false, rows: [row("one", "code", 200_000, 150_000, null), row("two", "generate", 100_000, 0, 20_000), row("three", "generate", 50_000, null, null), row("four", "summarize", 10_000, null, null)] },
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof UsageView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** With the menu beside it, or folded up above it on a phone. */
export const EachModel: Story = {
  render: (args) => (
    <TokensFrame who={{ roles: ["STAFF"], ...EVERY_STAFF_ACCESS }} current="/admin/tokens/usage" title="Usage" description="What every key used, the platform's own too.">
      <UsageView {...args} />
    </TokensFrame>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('nav[aria-label="Tokens"] [aria-current="page"]')).toHaveTextContent("Usage");
    const table = canvas.getByRole("region", { name: "Tokens for each model" });
    await expect(names(table)).toEqual(["code", "generate", "summarize"]);
    // A name opens the keys that used it.
    await expect(within(table).getByRole("link", { name: "summarize" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&by=key&model=summarize");
    await expect(canvas.queryByRole("link", { name: "All models" })).toBeNull();
    // The share is of the prompts that came with a count: 150,000 of 300,000.
    await expect(canvas.getByText("Read from cache", { selector: "dt" }).closest("div")).toHaveTextContent("50%150,000 tokens");
    await expect(within(table).getByRole("row", { name: /^code/ })).toHaveTextContent("150,000 (75%)Not reported");
    // Nothing cached and not reported are two things.
    await expect(within(table).getByRole("row", { name: /^generate/ })).toHaveTextContent("0 (0%)20,000");
    // Pressing the same heading again turns the order around.
    await expect(within(table).getByRole("columnheader", { name: "Tokens" })).toHaveAttribute("aria-sort", "descending");
    await expect(within(table).getByRole("link", { name: "Tokens" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&sort=tokens&order=asc");
    await expect(within(table).getByRole("link", { name: "Out" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&sort=out");
    await expect(canvas.queryByRole("link", { name: "Clear" })).toBeNull();
  },
};

export const EachPerson: Story = {
  args: { filters: toUsageFilters({ by: "person", sort: "cached", order: "asc", days: "7" }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Not reported comes last in both orders.
    await expect(names(canvas.getByRole("region", { name: "Tokens for each person's and team's keys" }))).toEqual(["Maya Okafor", "Not linked to anyone", "Sam Rivera"]);
    await expect(canvas.getByRole("link", { name: "7 days" })).toHaveAttribute("aria-current", "page");
    // The other choices stay when one changes.
    await expect(canvas.getByRole("link", { name: "Key" })).toHaveAttribute("href", "/admin/tokens/usage?days=7&by=key&sort=cached&order=asc");
  },
};

/** After a click on generate, or with that model picked in the box. */
export const OneModelsKeys: Story = {
  args: { filters: toUsageFilters({ model: "generate" }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "generate" })).toBeVisible();
    const table = canvas.getByRole("region", { name: "Tokens for each key" });
    await expect(names(table)).toEqual(["key-twoMaya Okafor", "key-threeSam Rivera"]);
    // Every model that key used, not only this one.
    await expect(within(table).getByRole("link", { name: "key-two" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&key=two");
    await expect(canvas.getByRole("link", { name: "All models" })).toHaveAttribute("href", "/admin/tokens/usage?days=30");
    const tables = within(canvas.getByRole("navigation", { name: "For each" }));
    await expect(tables.getByRole("link", { name: "Key" })).toHaveAttribute("aria-current", "page");
    // Another table keeps the model.
    await expect(tables.getByRole("link", { name: "Person or team" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&by=person&model=generate");
  },
};

/** The models that one key used. */
export const OneKeysModels: Story = {
  args: { filters: toUsageFilters({ key: "one" }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "key-one" })).toBeVisible();
    await expect(names(canvas.getByRole("region", { name: "Tokens for each model" }))).toEqual(["code"]);
    await expect(canvas.getByRole("link", { name: "All keys" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&by=key");
  },
};

export const OnePersonsKeys: Story = {
  args: { filters: toUsageFilters({ by: "key", person: "maya" }) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(names(canvas.getByRole("region", { name: "Tokens for each key" }))).toEqual(["key-oneMaya Okafor", "key-twoMaya Okafor"]);
    await expect(canvas.getByRole("heading", { name: "Maya Okafor" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Everyone" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&by=person");
    await expect(canvas.getByRole("combobox", { name: "Person or team" })).toHaveValue("maya");
    await expect(canvas.getByRole("combobox", { name: "Model" })).toHaveValue("");
    await expect(canvas.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/admin/tokens/usage?days=30&by=key");
  },
};

export const NothingMatches: Story = {
  args: { filters: toUsageFilters({ model: "image" }) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Nothing in the last 30 days matches. Try fewer filters.")).toBeVisible();
    await expect(within(canvasElement).getByRole("combobox", { name: "Model" })).toHaveValue("image");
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
