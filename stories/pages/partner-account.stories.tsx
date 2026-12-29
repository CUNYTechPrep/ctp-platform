import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { PartnerTeamsView } from "@/app/partner/teams/partner-teams-view";
import { PartnerChangesView } from "@/app/partner/changes/changes-view";
import { PartnerFellowsView } from "@/app/partner/fellows/fellows-view";
import { PartnerMonthsView } from "@/app/partner/months/months-view";
import { PartnerView } from "@/app/partner/partner-view";
import { PartnerNotice } from "@/components/ctp/partner-notice";
import type { AccountChange } from "@/lib/ai/account-changes";

const meta = { title: "Pages/PartnerAccount", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const base = { id: "anthropic:abc", name: "Example partner" };
const accounts = [base];
const account = { ...base, share: { state: "ok" as const, percent: 40 }, ctpLimit: 60, ownLimit: 40, holds: 40, tooLow: false };
const page = { state: "ok" as const, account, accounts };
const people = { ...base, others: 1, cohorts: ["C12"], fellows: [{ name: "Ana Ruiz", since: "2027-03-02" }, { name: "Ben Cole", since: null }], teams: [{ name: "Night Owls", cohort: "C12, Spring", since: "2027-03-10" }] };
const changes: AccountChange[] = [{ day: "2027-03-11", kind: "fellows", text: "CTP removed Cy Park" }, { day: "2027-03-09", kind: "limits", text: "You set the owner's limit to $40.00 a month" }, { day: "2027-03-03", kind: "fellows", text: "CTP added Cy Park" }, { day: "2027-03-01", kind: "owners", text: "CTP made you the owner" }];
const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

/** The account's share and limits, and the menu of the other pages. */
export const Owner: Story = {
  render: () => <PartnerView page={page} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Used this month").parentElement).toHaveTextContent("Used this month40%Of the monthly limit, up to yesterday");
    await expect(canvas.getByText("This one holds").parentElement).toHaveTextContent("Your limit$40.00");
    // There's one account, so nothing to pick, and no address says which.
    await expect(canvas.queryByRole("link", { name: "Example partner" })).toBeNull();
    const menu = within(canvas.getAllByRole("navigation", { name: "Your AI account" })[0]!);
    await expect(menu.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([["Account", "/partner"], ["Fellows and teams", "/partner/fellows"], ["Past usage", "/partner/months"], ["Changes", "/partner/changes"], ["Your models", "/partner/models"], ["Your teams", "/partner/teams"]]);
  },
};

/** Names, without amounts. */
export const WhoUsesIt: Story = {
  render: () => <PartnerFellowsView page={{ ...page, account: people }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fellows = canvas.getByRole("list", { name: "Fellows who use it" });
    await expect(fellows).toHaveTextContent("Ana RuizAdded Mar 2, 2027Ben ColeWe don't have the date");
    await expect(fellows).not.toHaveTextContent("$");
    await expect(canvas.getByRole("list", { name: "Teams that use it" })).toHaveTextContent("Night Owls, C12, SpringAdded Mar 10, 2027");
  },
};
export const NobodyUsesIt: Story = {
  render: () => <PartnerFellowsView page={{ ...page, account: { ...people, fellows: [], teams: [], others: 0 } }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No fellow of your cohorts uses it right now.")).toBeVisible();
  },
};

export const PastUsage: Story = {
  render: () => <PartnerMonthsView page={{ ...page, account: { ...base, months: [{ month: "2027-04", state: "ok", tokensIn: 1_200_000_000, tokensOut: 12_000_000 }, { month: "2027-03", state: "ok", tokensIn: 4_000_000, tokensOut: 0 }, { month: "2027-02", state: "no-tokens" }, { month: "2027-01", state: "few" }] } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Past usage");
    await expect(canvas.getByText("April 2027").parentElement).toHaveTextContent("About 1,200 million in, 12 million out");
    await expect(canvas.getByText("March 2027").parentElement).toHaveTextContent("About 4 million in, under 1 million out");
    await expect(canvas.getByText("February 2027").parentElement).toHaveTextContent("Tokens aren't available for this month");
    await expect(canvasElement).not.toHaveTextContent("$");
    await expect(canvas.getByText("January 2027").parentElement).toHaveTextContent("Not enough use to show");
  },
};
export const NoMonths: Story = {
  render: () => <PartnerMonthsView page={{ ...page, account: { ...base, months: [] } }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("No full month yet.")).toBeVisible();
  },
};
export const MonthsNotAvailable: Story = {
  render: () => <PartnerMonthsView page={{ ...page, account: { ...base, months: null } }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("These numbers aren't available right now.")).toBeVisible();
  },
};

export const Changes: Story = {
  render: () => <PartnerChangesView page={{ ...page, account: { ...base, changes, picked: null } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("list", { name: "Changes" })).getAllByRole("listitem")[0]).toHaveTextContent("CTP removed Cy ParkMar 11, 2027");
    await expect(canvas.getByRole("link", { name: "Limits" })).toHaveAttribute("href", "/partner/changes?account=anthropic%3Aabc&changes=limits");
  },
};

/** A limit that's lower than the keys add up to is saved, and it says what that means and whom to ask. */
export const LowerLimit: Story = {
  render: () => <PartnerView page={page} />,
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
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "unavailable" } } }} />,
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

/** Fewer than five fellows used it, so there are no numbers. */
export const TooFew: Story = {
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "few" } } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("There isn't enough use yet to show")).toBeVisible();
    await expect(canvas.queryByText(/%$/)).toBeNull();
  },
};

/** Two accounts to pick from, and one that's used up. */
export const TwoAccounts: Story = {
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "ok", percent: 100 }, tooLow: true }, accounts: [...accounts, { id: "anthropic:second", name: "Example second account" }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Example second account" })).toHaveAttribute("href", "/partner?account=anthropic%3Asecond");
    await expect(canvas.getByText("All of it")).toBeVisible();
    await expect(canvas.getByText(/Spending stops at \$40.00 a month. Contact CTP/)).toBeVisible();
    // The menu keeps the one that's picked.
    await expect(canvas.getAllByRole("link", { name: "Changes" })[0]).toHaveAttribute("href", "/partner/changes?account=anthropic%3Aabc");
  },
};

export const NoAccount: Story = { render: () => <PartnerView page={{ state: "none" }} /> };
export const NoAnswer: Story = { render: () => <PartnerView page={{ state: "unavailable" }} /> };

/** The teams staff linked them to, on a page of their own. */
export const Teams: Story = {
  render: () => <PartnerTeamsView teams={[{ name: "Night Owls", cohort: "C12, Spring", project: "A map of quiet places to study at night", projectUrl: "https://night-owls.example.com", repoUrl: "https://github.com/example-night-owls/study-map", members: [{ name: "Ana Lima", profile: "/people/ana", image: null }, { name: "Maya Okafor", profile: null, image: null }] }, { name: "Paper Boats", cohort: "C12, Spring", project: "", projectUrl: null, repoUrl: null, members: [] }]} />,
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
export const NoTeams: Story = { render: () => <PartnerTeamsView teams={[]} /> };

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
    await expect(canvasElement).not.toHaveTextContent("anything you write");
  },
};
