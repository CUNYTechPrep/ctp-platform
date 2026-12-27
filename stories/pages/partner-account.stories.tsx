import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { PartnerTeamsView } from "@/app/partner/teams/partner-teams-view";
import { PartnerView } from "@/app/partner/partner-view";
import { PartnerNotice } from "@/components/ctp/partner-notice";
import type { PartnerAccount } from "@/lib/ai/partner-account";

const meta = { title: "Pages/PartnerAccount", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const account: PartnerAccount = {
  id: "anthropic:abc", name: "Example partner", share: { state: "ok", percent: 40 }, months: [{ month: "2027-02", dollars: 1034 }, { month: "2027-01", dollars: null }], ctpLimit: 60, ownLimit: 40, holds: 40, tooLow: false, others: 1, cohorts: ["C12"],
  fellows: [{ name: "Ana Ruiz", since: "2027-03-02" }, { name: "Ben Cole", since: null }],
  teams: [{ name: "Night Owls", cohort: "C12, Spring", since: "2027-03-10" }],
  picked: null,
  changes: [{ day: "2027-03-11", kind: "fellows", text: "CTP removed Cy Park" }, { day: "2027-03-09", kind: "limits", text: "You set the owners' limit to $40.00 a month" }, { day: "2027-03-03", kind: "fellows", text: "CTP added Cy Park" }, { day: "2027-03-01", kind: "owners", text: "CTP made you an owner" }],
};
const page = { state: "ok" as const, account, accounts: [{ id: account.id, name: account.name }] };
const answer = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status });

/** The account's sums and limits, and names without amounts. */
export const Owner: Story = {
  render: () => <PartnerView page={page} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Used this month").parentElement).toHaveTextContent("Used this month40%Of the monthly limit, up to yesterday");
    await expect(canvas.getByText("February 2027").parentElement).toHaveTextContent("About $1,034");
    await expect(canvas.getByText("January 2027").parentElement).toHaveTextContent("Not enough use to show");
    await expect(canvas.getByText("This one holds").parentElement).toHaveTextContent("Your limit$40.00");
    const fellows = canvas.getByRole("list", { name: "Fellows who use it" });
    await expect(fellows).toHaveTextContent("Ana RuizAdded Mar 2, 2027Ben ColeWe don't have the date");
    await expect(fellows).not.toHaveTextContent("$");
    await expect(canvas.getByRole("list", { name: "Teams that use it" })).toHaveTextContent("Night Owls, C12, SpringAdded Mar 10, 2027");
    await expect(within(canvas.getByRole("list", { name: "Changes" })).getAllByRole("listitem")[0]).toHaveTextContent("CTP removed Cy ParkMar 11, 2027");
    await expect(canvas.getByRole("link", { name: "Limits" })).toHaveAttribute("href", "/partner?account=anthropic%3Aabc&changes=limits#changes");
    // There's one account, so nothing to pick.
    await expect(canvas.queryByRole("link", { name: "Example partner" })).toBeNull();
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
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "unavailable" }, months: null } }} />,
  play: async ({ canvasElement }) => {
    const send = spyOn(window, "fetch").mockImplementation(answer({ message: "We can't reach the account right now, so nothing changed. Try again in a minute." }, 503));
    const canvas = within(canvasElement);
    try {
      await userEvent.type(canvas.getByRole("textbox", { name: "Dollars a month" }), "5{Enter}");
      await expect(await canvas.findByRole("alert")).toHaveTextContent("nothing changed");
      await expect(canvas.queryByText(/^Saved/)).toBeNull();
      await expect(canvas.getByText("These numbers aren't available right now.")).toBeVisible();
      await expect(canvas.getByText("Not available")).toBeVisible();
    } finally {
      send.mockRestore();
    }
  },
};

/** Fewer than five fellows used it, so there are no numbers. */
export const TooFew: Story = {
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "few" }, months: [] } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("There isn't enough use yet to show")).toBeVisible();
    await expect(canvas.queryByText(/%$/)).toBeNull();
    await expect(canvas.getByText("No full month yet.")).toBeVisible();
  },
};

/** Two accounts to pick from, and one that's used up. */
export const TwoAccounts: Story = {
  render: () => <PartnerView page={{ ...page, account: { ...account, share: { state: "ok", percent: 100 }, tooLow: true, fellows: [], changes: [], others: 0 }, accounts: [...page.accounts, { id: "anthropic:second", name: "Example second account" }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Example second account" })).toHaveAttribute("href", "/partner?account=anthropic%3Asecond");
    await expect(canvas.getByText("All of it")).toBeVisible();
    await expect(canvas.getByText(/Spending stops at \$40.00 a month. Contact CTP/)).toBeVisible();
    await expect(canvas.getByText("No fellow of your cohorts uses it right now.")).toBeVisible();
  },
};

export const NoAccount: Story = { render: () => <PartnerView page={{ state: "none" }} /> };
export const NoAnswer: Story = { render: () => <PartnerView page={{ state: "unavailable" }} /> };

/** The teams staff linked them to, on a page of their own. */
export const Teams: Story = {
  render: () => <PartnerTeamsView teams={[{ name: "Night Owls", cohort: "C12, Spring", project: "A map of quiet places to study at night", projectUrl: "https://night-owls.example.com", repoUrl: "https://github.com/example-night-owls/study-map", members: ["Ana Lima", "Maya Okafor"] }, { name: "Paper Boats", cohort: "C12, Spring", project: "", projectUrl: null, repoUrl: null, members: [] }]} />,
  play: async ({ canvasElement }) => {
    const [owls, boats] = [...within(canvasElement).getByRole("list", { name: "Your teams" }).children] as HTMLElement[];
    await expect(within(owls!).getByRole("heading", { name: "Night Owls" })).toBeVisible();
    await expect(within(owls!).getByText("Ana Lima and Maya Okafor.")).toBeVisible();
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
  },
};
