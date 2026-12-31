import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { DashboardFrame } from "@/app/me/dashboard-frame";
import { PartnerHistoryView } from "@/app/partner/history/history-view";
import { PartnerLimitView } from "@/app/partner/limit/limit-view";
import { PartnerBar } from "@/app/partner/partner-bar";
import { PartnerDashboard, type PartnerDashboardProps } from "@/app/partner/partner-dashboard";
import { BackendTrouble } from "@/components/ctp/backend-trouble";
import { PartnerNotice } from "@/components/ctp/partner-notice";
import type { AccountChange } from "@/lib/ai/account-changes";
import type { PartnerBackend } from "@/lib/ai/partner-models";
import type { PartnerTeam } from "@/lib/teams/service";

const meta = { title: "Pages/PartnerAccount", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const base = { id: "anthropic:abc", name: "Example partner" };
const accounts = [base];
const people = { others: 1, cohorts: ["C12"], fellows: [{ name: "Ana Ruiz", since: "2027-03-02" }, { name: "Ben Cole", since: null }], teams: [{ name: "Night Owls", cohort: "C12, Spring", since: "2027-03-10" }] };
const month = { ...base, used: { state: "ok" as const, usd: 31.25, tokensIn: 12_345_678, tokensOut: 910_111 }, newThisMonth: false, ctpLimit: 60, ownLimit: 40, holds: 40, tooLow: false };
const account = { ...month, ...people };
const page = { state: "ok" as const, account, accounts };
const teams: PartnerTeam[] = [{ name: "Night Owls", cohort: "C12, Spring", project: "A map of quiet places to study at night", projectUrl: "https://night-owls.example.com", repoUrl: "https://github.com/example-night-owls/study-map", members: [{ name: "Ana Lima", profile: "/people/ana", image: null }, { name: "Maya Okafor", profile: null, image: null }] }, { name: "Paper Boats", cohort: "C12, Spring", project: "", projectUrl: null, repoUrl: null, members: [] }];
const changes: AccountChange[] = [{ day: "2027-03-11", kind: "fellows", text: "CTP removed Cy Park" }, { day: "2027-03-09", kind: "limits", text: "You set the owner's limit to $40.00 a month" }, { day: "2027-03-03", kind: "fellows", text: "CTP added Cy Park" }, { day: "2027-03-01", kind: "owners", text: "CTP made you the owner" }];
const past = { ...page, account: { ...base, changes, picked: null, months: [{ month: "2027-04", state: "ok" as const, tokensIn: 1_234_567_890, tokensOut: 12_000_001 }, { month: "2027-03", state: "ok" as const, tokensIn: 41, tokensOut: 1 }, { month: "2027-02", state: "no-tokens" as const }] } };
const NOW = new Date("2027-03-19T12:00:00Z");
const ownKey: PartnerBackend = {
  short: "acme", name: "Our own models", status: "ready", format: "anthropic", address: "https://api.anthropic.com", host: "api.anthropic.com", extras: { headers: [], query: [] }, last4: "x7Qa", canOffer: [],
  models: [{ name: "claude-haiku-5-5", model: "claude-haiku-5-5", limit: null }], limit: 100_000_000, ownerLimit: 50_000_000, keyLimit: null, ownerKeyLimit: null, over: false, used: 9_412_345, fellows: [], teams: [],
};
const limitPage = { state: "ok" as const, account: month, accounts };
const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

/** Their dashboard, in the frame it's in. As on the page, only someone with an account has it in the bar. */
const Dashboard = ({ page: shown = page, inBar = shown.state === "ok", ...props }: Partial<PartnerDashboardProps>) => (
  <DashboardFrame pages={[]} current="/me" bar={inBar && shown.state === "ok" ? (who) => <PartnerBar account={shown.account} now={NOW} who={who} /> : undefined}>
    <PartnerDashboard page={shown} models={{ state: "off" }} teams={teams} inBar={inBar} {...props} />
  </DashboardFrame>
);

/** How much of the limit is used is the first thing they read. Then the numbers, their teams and who uses it. */
export const Owner: Story = {
  render: () => <Dashboard />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["This month", "Your teams", "Who uses your account"]);
    const bar = within(canvas.getByRole("heading", { level: 1, name: "$31.25 of your $40.00 limit is used." }).closest("header")!);
    await expect(bar.getByText("Your AI account, Example partner")).toBeVisible();
    await expect(bar.getByText("March")).toBeVisible();
    await expect(bar.getByText("The count starts again on April 1.")).toBeVisible();
    await expect(bar.getByText("At the limit, everything on your account stops until then.")).toBeVisible();
    await expect(bar.getByText(/^Only you can open this page/)).toBeVisible();
    await expect(bar.getByRole("link", { name: "Change your limit" })).toHaveAttribute("href", "/partner/limit?account=anthropic%3Aabc");
    // Their limit has a page of its own, so there's no box here.
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.getByText("Used").parentElement).toHaveTextContent("Used$31.2512,345,678 tokens in, 910,111 out");
    await expect(canvas.getByText("This one holds").parentElement).toHaveTextContent("Your limit$40.00");
    // There's one account, so nothing to pick.
    await expect(canvas.queryByRole("link", { name: "Example partner" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Past months, and what was changed" })).toHaveAttribute("href", "/partner/history?account=anthropic%3Aabc");
    // Names and days, without amounts.
    const fellows = canvas.getByRole("list", { name: "Fellows who use it" });
    await expect(fellows).toHaveTextContent("Ana RuizAdded Mar 2, 2027Ben ColeWe don't have the date");
    await expect(fellows).not.toHaveTextContent("$");
    await expect(canvas.getByRole("list", { name: "Teams that use it" })).toHaveTextContent("Night Owls, C12, SpringAdded Mar 10, 2027");
    await expect(canvas.getByText(/^They know that you can see their name and how much is used/)).toBeVisible();
    await expect(canvas.getByText(/^One more key is with someone/)).toBeVisible();
  },
};
export const OwnerOnAPhone: Story = { tags: ["!design-system"], render: () => <Dashboard />, globals: { viewport: { value: "mobile1" } } };

/** With a key of their own too. Each row opens its models. */
export const WithAKeyOfTheirOwn: Story = {
  render: () => <Dashboard models={{ state: "ok", ready: true, backends: [ownKey, { ...ownKey, short: "lab", name: "Lab", status: "needs_approval", limit: null, ownerLimit: null, used: 1 }] }} />,
  play: async ({ canvasElement }) => {
    const [first, second] = within(within(canvasElement).getByRole("list", { name: "Your own AI keys" })).getAllByRole("listitem");
    await expect(first!).toHaveTextContent("Our own modelsOn. 9,412,345 tokens of 50,000,000 tokens usedModels");
    await expect(within(first!).getByRole("link", { name: "Our own models" })).toHaveAttribute("href", "/partner/models/acme");
    await expect(second!).toHaveTextContent("LabWaiting for CTP. 1 token usedModels");
    // The key itself is never here, not even the end of it.
    await expect(canvasElement).not.toHaveTextContent("x7Qa");
  },
};

/** Someone who's also a mentor has more on their dashboard, so the bar is the usual one, and the way to their limit is on the card. */
export const WithAnotherRole: Story = {
  render: () => <Dashboard inBar={false} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your dashboard" })).toBeVisible();
    const card = within(canvas.getByRole("region", { name: "Example partner, this month" }));
    await expect(card.getByText("At the limit, everything on this account stops until the 1st.")).toBeVisible();
    await expect(card.getByRole("link", { name: "Change your limit" })).toHaveAttribute("href", "/partner/limit?account=anthropic%3Aabc");
  },
};

/** Neither they nor CTP set a limit. */
export const NoLimit: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, ctpLimit: null, ownLimit: null, holds: null } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("$31.25 is used this month.");
    await expect(canvas.getByRole("link", { name: "Set your limit" })).toBeVisible();
    await expect(canvas.queryByText(/This one holds/)).toBeNull();
  },
};
/** They stopped everything with a 0. */
export const Stopped: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, ownLimit: 0, holds: 0 } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Your limit is $0.00, so everything on your account is stopped.");
    await expect(canvas.getByText("Change your limit to start it again.")).toBeVisible();
  },
};
export const NobodyUsesIt: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, fellows: [], teams: [], others: 0 } }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No fellow of your cohorts uses it right now.")).toBeVisible();
  },
};

/** The teams staff linked them to. */
export const Teams: Story = {
  render: () => <Dashboard page={{ state: "none" }} />,
  play: async ({ canvasElement }) => {
    const [owls, boats] = [...within(canvasElement).getByRole("list", { name: "Your teams" }).children] as HTMLElement[];
    await expect(within(owls!).getByRole("heading", { name: "Night Owls" })).toBeVisible();
    const members = within(within(owls!).getByRole("list", { name: "On Night Owls" }));
    await expect(members.getAllByRole("listitem").map((line) => line.textContent)).toEqual(["ALAna Lima", "MOMaya Okafor"]);
    await expect(members.getAllByRole("link")).toHaveLength(1);
    await expect(members.getByRole("link", { name: "Ana Lima" })).toHaveAttribute("href", "/people/ana");
    await expect(within(owls!).getByRole("link", { name: "Open the project of Night Owls, in a new tab" })).toHaveAttribute("href", "https://night-owls.example.com");
    await expect(within(owls!).getByRole("link", { name: "See the code on GitHub of Night Owls, in a new tab" })).toHaveAttribute("href", "https://github.com/example-night-owls/study-map");
    await expect(boats!).toHaveTextContent("No project yetNobody is on it yet.");
  },
};

/** Nothing yet: one line on what happens next. */
export const NothingYet: Story = {
  render: () => <Dashboard page={{ state: "none" }} teams={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/It's here once CTP links you to one/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Your models" })).toHaveAttribute("href", "/partner/models");
  },
};
export const NoAnswer: Story = { render: () => <Dashboard page={{ state: "unavailable" }} /> };

/** What was used each month and what was changed, on one page. */
export const History: Story = {
  render: () => <PartnerHistoryView over={null} page={past} keys={[{ short: "acme", name: "Our own models", months: [{ month: "2027-04", state: "ok", tokensIn: 7, tokensOut: 3 }] }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("History");
    const months = within(canvas.getByRole("region", { name: "Past months of Example partner" }));
    await expect(months.getByText("April 2027").parentElement).toHaveTextContent("1,234,567,890 tokens in, 12,000,001 out");
    await expect(months.getByText("March 2027").parentElement).toHaveTextContent("41 tokens in, 1 out");
    await expect(months.getByText("February 2027").parentElement).toHaveTextContent("Tokens aren't available for this month");
    await expect(canvas.getByRole("region", { name: "Past months of Our own models" })).toHaveTextContent("7 tokens in, 3 out");
    await expect(within(canvas.getByRole("list", { name: "Changes" })).getAllByRole("listitem")[0]).toHaveTextContent("CTP removed Cy ParkMar 11, 2027");
    await expect(canvas.getByRole("link", { name: "Limits" })).toHaveAttribute("href", "/partner/history?account=anthropic%3Aabc&changes=limits");
  },
};
export const NoMonths: Story = {
  render: () => <PartnerHistoryView over={null} page={{ ...past, account: { ...past.account, months: [] } }} keys={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No full month yet.")).toBeVisible();
  },
};
export const MonthsNotAvailable: Story = {
  render: () => <PartnerHistoryView over={null} page={{ ...past, account: { ...past.account, months: null } }} keys={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("These numbers aren't available right now.")).toBeVisible();
  },
};
export const NoHistory: Story = { render: () => <PartnerHistoryView over={null} page={{ state: "none" }} keys={[]} /> };
/** They may have a key of their own, so it doesn't say that there's nothing. */
export const KeysThatDontAnswer: Story = {
  render: () => <PartnerHistoryView over={null} page={{ state: "none" }} keys={[]} keysUnavailable />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^We can't reach their past months right now/)).toBeVisible();
    await expect(within(canvasElement).queryByText("Nothing yet")).toBeNull();
  },
};

/** Their limit, on a page of its own. What's wrong with a key is right under the bar, as on all their pages. */
export const Limit: Story = {
  render: () => <PartnerLimitView page={limitPage} over={<div className="mb-8"><BackendTrouble troubles={[{ short: "acme", name: "Our own models", kind: "key", since: "2027-03-18" }]} words={{ key: "Put in a new key.", limit: "It works again next month.", off: "Ask CTP about it." }} hrefOf={(short) => `/partner/models/${short}`} /></div>} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", { level: 1, name: "Your limit" });
    await expect(canvas.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/me?account=anthropic%3Aabc");
    await expect(title.compareDocumentPosition(canvas.getByRole("region", { name: "Needs attention" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Change your monthly limit", "This month"]);
    await expect(canvas.getByText(/0 stops everything now/)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Dollars a month" })).toHaveValue("40");
    await expect(canvas.getByText("Used").parentElement).toHaveTextContent("Used$31.25");
    // Nobody's name is on this page.
    await expect(canvasElement).not.toHaveTextContent(/Ana|Ben|Night Owls/);
  },
};
export const LimitOnAPhone: Story = { tags: ["!design-system"], render: () => <PartnerLimitView page={limitPage} over={null} />, globals: { viewport: { value: "mobile1" } } };
/** They pick which account it's for. */
export const LimitOfOneOfTwo: Story = {
  render: () => <PartnerLimitView page={{ ...limitPage, accounts: [...accounts, { id: "anthropic:second", name: "Example second account" }] }} over={null} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Example second account" })).toHaveAttribute("href", "/partner/limit?account=anthropic%3Asecond");
  },
};
export const LimitWithoutAnAccount: Story = {
  render: () => <PartnerLimitView page={{ state: "none" }} over={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "No account yet" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Your models" })).toHaveAttribute("href", "/partner/models");
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};
export const LimitNoAnswer: Story = {
  render: () => <PartnerLimitView page={{ state: "unavailable" }} over={null} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/its limits still hold/)).toBeVisible();
    await expect(within(canvasElement).queryByRole("textbox")).toBeNull();
  },
};

/** A limit that's lower than the keys add up to is saved, and it says what that means and whom to ask. */
export const LowerLimit: Story = {
  render: () => <PartnerLimitView page={limitPage} over={null} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ ok: true, tooLow: true }));
    const canvas = within(canvasElement);
    try {
      const box = canvas.getByRole("textbox", { name: "Dollars a month" });
      await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.clear(box);
      await userEvent.type(box, "lots");
      await expect(box).toBeInvalid();
      await expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled();
      await userEvent.clear(box);
      await userEvent.type(box, "20{Enter}");
      const status = await canvas.findByRole("status");
      await waitFor(() => expect(status).toHaveTextContent("Saved. Your limit is $20.00 a month now."));
      await expect(status).toHaveTextContent("spending stops there. Please contact CTP to adjust the limits of the keys.");
      await expect(send).toHaveBeenCalledExactlyOnceWith("/api/partner/limit", expect.objectContaining({ method: "PUT", body: '{"account":"anthropic:abc","limit":20}' }));
      send.mockImplementation(answer({ ok: true, tooLow: false }));
      await userEvent.clear(box);
      await userEvent.click(canvas.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(status).toHaveTextContent("You have no limit of your own now."));
      await expect(status).not.toHaveTextContent("contact CTP");
    } finally {
      send.mockRestore();
    }
  },
};

export const NotSaved: Story = {
  render: () => <PartnerLimitView page={{ ...limitPage, account: { ...month, used: { state: "unavailable" } } }} over={null} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ message: "We can't reach the account right now, so nothing changed. Try again in a minute." }, 503));
    const canvas = within(canvasElement);
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Dollars a month" }), "5{Enter}");
      await expect(await canvas.findByRole("alert")).toHaveTextContent("nothing changed");
      await expect(canvas.queryByText(/^Saved/)).toBeNull();
      await expect(canvas.getByText("Not available")).toBeVisible();
    } finally {
      send.mockRestore();
    }
  },
};

/** One fellow used it a little. The partner sees the total then too. */
export const LittleUse: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, used: { state: "ok", usd: 0.02, tokensIn: 1234, tokensOut: 56 } } }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Used").parentElement).toHaveTextContent("Used$0.021,234 tokens in, 56 out");
  },
};

/** They became the owner during the month, and the router only knows what it cost. */
export const NewOwner: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, used: { state: "ok", usd: 12.5, tokensIn: null, tokensOut: null }, newThisMonth: true } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Used").parentElement).toHaveTextContent("Used$12.50Tokens aren't available for this month");
    await expect(canvas.getByText(/What was used on it before that counts too/)).toBeVisible();
  },
};

/** Two accounts to pick from, and one that's used up. */
export const TwoAccounts: Story = {
  render: () => <Dashboard page={{ ...page, account: { ...account, used: { state: "ok", usd: 40, tokensIn: 16_000_000, tokensOut: 1_000_000 }, tooLow: true }, accounts: [...accounts, { id: "anthropic:second", name: "Example second account" }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Example second account" })).toHaveAttribute("href", "/me?account=anthropic%3Asecond");
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("$40.00 of your $40.00 limit is used.");
    await expect(canvas.getByText(/Spending stops at \$40.00 a month. Contact CTP/)).toBeVisible();
  },
};

/** On the fellow's own profile. */
export const FellowIsTold: Story = {
  render: () => (
    <div className="grid gap-4">
      <PartnerNotice since="2027-03-02" named />
      <PartnerNotice since={null} named />
      <PartnerNotice since="2027-03-02" named={false} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/They can see your name and that you've used it since Mar 2, 2027/)).toBeVisible();
    await expect(within(canvasElement).getAllByText(/they may be able to read your prompts and the answers through their AI provider/)).toHaveLength(3);
    await expect(within(canvasElement).getAllByText(/They see how much everyone on the account uses together\. When only one or two people use it, that total can show roughly what each of them used\./)).toHaveLength(3);
    await expect(canvasElement).not.toHaveTextContent("anything you write");
  },
};
