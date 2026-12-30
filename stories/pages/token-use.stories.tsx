import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { HomeworkUseView } from "@/app/admin/tokens/homework-use-view";
import { HelpUseSection } from "@/components/homework/help-use";
import { TokenTable } from "@/components/homework/token-table";
import type { PlatformTokens, Used } from "@/lib/ai/tokens";
import { NO_VOICE, type PlatformVoice, type VoiceUsed } from "@/lib/ai/voice";
import { quotaOf } from "@/lib/homework/quota";

const used = (tokensIn: number, tokensOut: number, requests: number, people: number): Used => ({ tokensIn, tokensOut, tokensCached: Math.round(tokensIn / 4), tokensStored: Math.round(tokensIn / 50), cachedOf: tokensIn, requests, people });
/** As in the older replies. */
const untold = { tokensCached: null, tokensStored: null, cachedOf: 0 };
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
  brainstorms: [],
  people: [
    { userId: "1", name: "Maya Okafor", used: used(61_000, 5_100, 44, 1) },
    { userId: "2", name: null, used: { ...used(22_000, 2_400, 19, 1), ...untold } },
  ],
};

const spoke = (replies: number, questions: number, people: number, more: Partial<VoiceUsed> = {}): VoiceUsed => ({ replies, characters: replies * 240, credits: replies * 120, questions, seconds: questions * 11, estUsd: questions * 0.0001, missing: false, people, ...more });
const voice: PlatformVoice = {
  all: spoke(64, 71, 6, { missing: true }),
  tries: 5,
  days: [{ day: "2027-03-30", used: spoke(40, 44, 6) }, { day: "2027-03-29", used: spoke(24, 27, 3, { estUsd: null, missing: true }) }],
  items: [{ itemId: "b", week: 1, title: "Tables for a vet's office", used: spoke(64, 71, 6, { missing: true }) }],
  people: [{ userId: "1", name: "Maya Okafor", used: spoke(30, 28, 1) }, { userId: "2", name: null, used: spoke(0, 9, 1, { estUsd: null, missing: true }) }],
};
const noVoice: PlatformVoice = { all: NO_VOICE, tries: 0, days: [], items: [], people: [] };

const meta = { title: "Pages/TokenUse", component: HomeworkUseView, args: { tokens, voice, period: 30 }, parameters: { layout: "padded" } } satisfies Meta<typeof HomeworkUseView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Platform: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("673,700")).toBeVisible();
    // The share is in words, and a missing count isn't a 0.
    const people = within(canvas.getByRole("region", { name: "Tokens for each person" })).getAllByRole("row");
    await expect(people[1]).toHaveTextContent("15,250 (25%)");
    await expect(people[2]).toHaveTextContent("Not reported");
    await expect(canvas.getByRole("link", { name: "30 days" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(canvas.getByText("Show each day as a table"));
    const table = canvas.getByRole("region", { name: "Tokens for each day" });
    await expect(within(table).getAllByRole("rowheader")[0]).toHaveTextContent("Mar 30");
    // The graph's colors have words too.
    await expect(canvas.getByText("Interviewer 351,000, Hints 100,000")).toBeVisible();
  },
};

/** In units of its own, next to the tokens. What nobody reported isn't 0, and none of it can be. */
export const Voice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = within(canvas.getByRole("region", { name: "Voice" }));
    await expect(section.getByText("15,360 characters read, 7,680 credits")).toBeVisible();
    await expect(section.getByText("13 minutes of audio, it cost less than $0.01")).toBeVisible();
    await expect(section.getByText(/^5 of these were TAs and instructors/)).toBeVisible();
    const cells = (label: string) => within(section.getByRole("region", { name: label })).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell").map(({ textContent }) => textContent));
    await expect(cells("Voice for each day")[1]).toEqual(["24", "5,760", "2,880", "27", "5", "Not reported", "3"]);
    await expect(cells("Voice for each person")[1]).toEqual(["0", "0", "0", "9", "1.7", "Not reported"]);
    await expect(section.getByText(/Those are left out of the sums/)).toBeVisible();
    // The tokens are the same as without it.
    await expect(canvas.getByText("673,700")).toBeVisible();
  },
};

/** By team and week. Nobody is counted, because it isn't saved who asked. */
export const WithBrainstorm: Story = {
  args: { tokens: { ...tokens, all: used(620_400, 62_300, 552, 41), features: [...tokens.features, { feature: "BRAINSTORM", used: used(8_000, 1_000, 4, 0) }], brainstorms: [{ from: "2027-03-29", teamId: "owls", team: "Night Owls", used: used(5_000, 600, 3, 0) }, { from: "2027-03-22", teamId: "makers", team: "Badge Makers", used: used(3_000, 400, 1, 0) }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = within(canvas.getByRole("region", { name: "Tokens for each team's Brainstorm" })).getAllByRole("rowheader").map(({ textContent }) => textContent);
    await expect(rows).toEqual(["Night OwlsWeek of Mar 29", "Badge MakersWeek of Mar 22"]);
    await expect(canvas.getByText("Not counted")).toBeVisible();
    // What each person used is without it, so it's the same as in the first story.
    await expect(canvas.getByText("16,432 tokens each, without Brainstorm")).toBeVisible();
  },
};

/** The staff of one track, when none of the fellows they manage used any. */
export const OneTrack: Story = {
  args: { tokens: { ...tokens, people: [] }, voice: { ...voice, people: [] }, all: false },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No fellow you manage used any.")).toBeVisible();
    await expect(within(canvasElement).getByText("No fellow you manage used it.")).toBeVisible();
    await expect(within(canvasElement).getByText(/^Up to ten of the fellows you manage/)).toBeVisible();
  },
};

export const NothingUsed: Story = {
  args: { tokens: { all: none, days: days.map(({ day }) => ({ day, used: none, features: {} })), features: [], items: [], brainstorms: [], people: [] }, voice: noVoice },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Nothing used yet")).toBeVisible();
    await expect(within(canvasElement).getByText("Nobody used voice in the last 30 days.")).toBeVisible();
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

const OWN = [{ itemId: "a", week: 1, title: "Which plants are thirsty?", used: used(4_000, 400, 6, 1), features: { INTERVIEWER: 3_000, HINTS: 1_400 } }];

const at = (hour: number, minute = 0) => new Date(Date.UTC(2027, 2, 1, 5 + hour, minute));
const limit = (name: string, count: number, times: Date[]) => ({ name, times, quota: quotaOf({ limit: count, used: times.length, start: at(0), end: at(24), now: at(15), since: times[0] }) });
const every = (count: number, from: number) => Array.from({ length: count }, (_, index) => at(from, index * 9));

const now = at(15);
const limits = [limit("Interviewer messages", 60, every(12, 9)), limit("Drawings you describe", 30, every(17, 12)), limit("Hints", 12, every(10, 10)), limit("Agent logs", 5, every(5, 13))];

/** On a fellow's own dashboard. Each limit for today: fine, too fast, nearly out, and out. */
export const OnTheirDashboard: Story = {
  render: () => <HelpUseSection now={now} use={{ own: true, limits, tokens: OWN, voice: [{ itemId: "a", week: 1, title: "Which plants are thirsty?", used: spoke(6, 7, 1) }], models: null, code: [{ id: "1", name: "code-1", used: 8.4, limit: 10 }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 2, name: "Your AI help" })).toBeVisible();
    const says = canvas.getAllByRole("figure").map((figure) => figure.textContent);
    await expect(says[0]).toContain("12 of 60 used, 48 left");
    await expect(says[0]).not.toMatch(/runs out|running out/);
    await expect(says[1]).toMatch(/At this pace it runs out around \d+ PM/);
    await expect(says[2]).toContain("Close to running out. It starts over at midnight.");
    await expect(says[3]).toContain("That's all of it.");
    await expect(says[4]).toMatch(/\$8\.40 of \$10\.00 used, \$1\.60 left.*Close to running out\. It starts over on Apr 1\./);
    // It has no numbers of the others.
    await expect(canvas.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual(["Homework", "Interviewer", "Hints", "Total", "Homework", "Voice replies", "Characters read", "Credits", "Spoken questions", "Minutes of audio", "Estimated cost"]);
    await expect(canvas.getByText(/4,400 so far/)).toBeVisible();
  },
};

/** For staff, on a fellow's private page. Nothing used yet, and no answer from the router: never a zero for that. */
export const ForStaff: Story = {
  render: () => <HelpUseSection now={now} use={{ own: false, limits: [limit("Interviewer messages", 60, []), limit("Hints", 12, [])], tokens: [], voice: [], code: "unavailable", models: "unavailable" }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { level: 2, name: "AI help" })).toBeVisible();
    await expect(within(canvasElement).getAllByText(/These numbers aren't available right now\./)).toHaveLength(2);
    await expect(canvasElement).not.toHaveTextContent("$");
  },
};

export const NothingOnTheHomeworkPage: Story = { render: () => <TokenTable items={[]} /> };

/** Each key has a budget of its own, so each has a graph with its name. */
export const FellowWithTwoKeys: Story = {
  render: () => <HelpUseSection now={now} use={{ own: true, limits: [], tokens: [], voice: [], models: null, code: [{ id: "1", name: "code-1", used: 8.4, limit: 10, expires: "2098-05-16T04:00:00.000Z", prompt: { limit: 90_000, own: 90_000 } }, { id: "2", name: "code-2", used: 1, limit: 10, state: "paused" }] }} />,
  play: async ({ canvasElement }) => {
    const [first, second] = within(canvasElement).getAllByRole("figure");
    await expect(first).toHaveTextContent(/Key code-1.*\$8\.40 of \$10\.00/);
    await expect(second).toHaveTextContent(/Key code-2.*\$1\.00 of \$10\.00/);
    await expect(within(canvasElement).getByText("Key code-1 works until May 15, 2098.")).toBeVisible();
    await expect(within(canvasElement).getByText(/^One prompt with key code-1 can have up to 90,000 tokens\./)).toBeVisible();
    await expect(within(canvasElement).getByText("Key code-2 is paused. Ask staff about it.")).toBeVisible();
  },
};

/** One of the keys that share the limits has no numbers, so the list wouldn't be whole. */
export const FellowWithoutAllNumbers: Story = {
  tags: ["!design-system"],
  render: () => <HelpUseSection now={now} use={{ own: true, limits: [], tokens: [], voice: [], models: null, code: [{ id: "1", name: "Laptop, Pictures", used: 8.4, limit: 10, can: ["code", "image"] }] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("figure")).toHaveTextContent(/\$8\.40 of \$10\.00/);
    await expect(within(canvasElement).getByText("The other limits aren't available right now.")).toBeVisible();
  },
};

/** Someone who can only look: each part of their own key, with its limit. A key the router said nothing about has no numbers. */
export const FellowWithModelKeys: Story = {
  render: () => (
    <HelpUseSection
      now={now}
      use={{
        own: true,
        limits: [],
        tokens: [],
        voice: [],
        code: null,
        models: [
          { id: "6", name: "models-6", expires: "2098-05-16T04:00:00.000Z", prompt: { limit: 60_000, own: null }, parts: [{ name: "claude", used: 0.12, limit: 0.8, unit: "usd", period: "hour" }, { name: "generate", used: 0.31, limit: null, unit: "usd", period: "month" }, { name: "image", used: 3, limit: 3, unit: "usd", period: "month" }, { name: "speak", used: 1200, limit: 9000, unit: "credits", period: "month" }] },
          { id: "7", name: "models-7", state: "paused" },
        ],
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const parts = within(canvas.getByRole("list", { name: "Limits of key models-6" })).getAllByRole("listitem").map(({ textContent }) => textContent);
    await expect(parts).toEqual(["Claude models, all together$0.12 of $0.80 an hour", "Text$0.31 used this month, with no limit for the month", "Making images$3.00 of $3.00 a month Used up", "Speech1,200 credits of 9,000 credits a month"]);
    await expect(canvas.getByText(/still stop at the hourly limit/)).toBeVisible();
    await expect(canvas.getByText(/^One prompt can have up to 60,000 tokens\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "What to do when it's too long" })).toHaveAttribute("href", "/docs/token-use#when-a-prompt-is-too-long");
    await expect(canvas.getByText(/is paused\. Ask staff about it\./)).toBeVisible();
    await expect(canvas.getByText("These numbers aren't available right now.")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};
