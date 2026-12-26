import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { TokensView } from "@/app/admin/tokens/tokens-view";
import { DayLimits } from "@/app/homework/day-limits";
import { OwnTokens, TokenTable } from "@/app/homework/token-table";
import type { PlatformTokens, Used } from "@/lib/ai/tokens";
import { quotaOf } from "@/lib/homework/quota";

const used = (tokensIn: number, tokensOut: number, requests: number, people: number): Used => ({ tokensIn, tokensOut, requests, people });
const none = used(0, 0, 0, 0);
const days = Array.from({ length: 30 }, (_, index) => ({ day: `2027-03-${String(index + 1).padStart(2, "0")}`, features: index % 7 === 5 ? {} : { INTERVIEWER: 6_000 + ((index * 977) % 9_000), HINTS: 3_000, TRYING: 1_200, DRAWING: (index % 4) * 1_500 }, used: index % 7 === 5 ? none : used(9_000 + ((index * 7_919) % 31_000), 1_200 + ((index * 577) % 2_600), 20, 9) }));
const tokens: PlatformTokens = {
  all: used(612_400, 61_300, 548, 41),
  days,
  features: [
    { feature: "INTERVIEWER", used: used(402_000, 38_200, 310, 33) },
    { feature: "HINTS", used: used(88_000, 7_100, 91, 28) },
    { feature: "DRAWING", used: used(30_000, 2_000, 30, 11) },
    { feature: "TRYING", used: used(92_400, 14_000, 117, 4) },
  ],
  items: [
    { itemId: "a", week: 2, title: "Which plants are thirsty?", used: used(410_000, 41_000, 340, 30), features: { INTERVIEWER: 351_000, HINTS: 100_000 } },
    { itemId: "b", week: 1, title: "Tables for a vet's office", used: used(202_400, 20_300, 208, 22), features: { DRAWING: 180_700, TRYING: 42_000 } },
  ],
  people: [
    { userId: "1", name: "Maya Okafor", used: used(61_000, 5_100, 44, 1) },
    { userId: "2", name: null, used: used(22_000, 2_400, 19, 1) },
  ],
};

const meta = { title: "Pages/TokenUse", component: TokensView, args: { tokens, period: 30 }, parameters: { layout: "padded" } } satisfies Meta<typeof TokensView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Platform: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("673,700")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "30 days" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(canvas.getByText("Show each day as a table"));
    const table = canvas.getByRole("region", { name: "Tokens for each day" });
    await expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Mar 30");
    // The graph's colors have words too.
    await expect(canvas.getByText("Interviewer 351,000, Hints 100,000")).toBeVisible();
  },
};

export const NothingUsed: Story = {
  args: { tokens: { all: none, days: days.map(({ day }) => ({ day, used: none, features: {} })), features: [], items: [], people: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Nothing used yet")).toBeVisible();
  },
};

export const OnTheHomeworkPage: Story = {
  render: () => (
    <TokenTable
      items={[
        { itemId: "a", week: 1, title: "Which plants are thirsty?", used: used(40_000, 4_000, 60, 11), features: { INTERVIEWER: 30_000, HINTS: 14_000 } },
        { itemId: "b", week: 1, title: "Tables for a vet's office", used: used(9_000, 900, 12, 3), features: { DRAWING: 9_900 } },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole("rowheader", { name: /plants/ }).closest("tr")!;
    await expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["30,000", "14,000", "0", "44,000", "11", "4,000"]);
  },
};

/** A fellow sees their own numbers, without anyone else's or the average. */
export const AFellowsOwn: Story = {
  render: () => <OwnTokens items={[{ itemId: "a", week: 1, title: "Which plants are thirsty?", used: used(4_000, 400, 6, 1), features: { INTERVIEWER: 3_000, HINTS: 1_400 } }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Homework", "Interviewer", "Hints", "Total"]);
    await expect(canvas.getByText(/You used 4,400 tokens/)).toBeVisible();
  },
};

const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 2, 1, 5 + hour, minute));
const limit = (name: string, count: number, times: Date[]) => ({ name, times, quota: quotaOf({ limit: count, used: times.length, start: at(0), end: at(24), now: at(15), since: times[0] }) });
const every = (count: number, from: number) => Array.from({ length: count }, (_, index) => at(from, index * 9));

/** Each limit for today: fine, too fast, nearly out, and out. */
export const LimitsToday: Story = {
  render: () => <DayLimits limits={[limit("Interviewer messages", 60, every(12, 9)), limit("Drawings you describe", 30, every(17, 12)), limit("Hints", 12, every(10, 10)), limit("Agent logs", 5, every(5, 13))]} />,
  play: async ({ canvasElement }) => {
    const says = within(canvasElement).getAllByRole("figure").map((figure) => figure.textContent);
    await expect(says[0]).toContain("12 of 60 used, 48 left");
    await expect(says[0]).not.toMatch(/runs out|running out/);
    await expect(says[1]).toMatch(/At this pace it runs out around \d+ PM/);
    await expect(says[2]).toContain("Close to running out. It starts over at midnight.");
    await expect(says[3]).toContain("That's all of it.");
  },
};

/** Nothing used yet, so there's nothing to draw. */
export const LimitsUntouched: Story = { render: () => <DayLimits limits={[limit("Interviewer messages", 60, []), limit("Hints", 12, [])]} /> };

export const NothingOnTheHomeworkPage: Story = { render: () => <TokenTable items={[]} /> };
