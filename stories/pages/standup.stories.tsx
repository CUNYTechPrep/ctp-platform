import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { OwnPlanView } from "../../app/me/team/plan/plan-view";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { TeamStandup } from "../../lib/standup/service";
import type { OwnPlan } from "../../lib/team-plan/service";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const sent = () => JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body));
const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];
const AT = "2027-03-05T20:10:00.000Z";
const note = { did: "Drew the tables.", next: "Search.", inTheWay: "Waits for a list of buildings.", at: AT, by: "Ana Lima" };

const owls: TeamStandup = {
  id: "owls",
  name: "Night Owls",
  cohort: "C12, Spring",
  weeks: [6, 5, 4, 3],
  week: 6,
  locked: false,
  tpm: { name: "Ana Lima", you: false },
  people: [
    { member: "ana", name: "Ana Lima", you: false, note: null, own: { did: "The map.", next: "Real spots.", inTheWay: "", at: AT, by: null } },
    { member: "ben", name: "Ben Cole", you: false, note: null, own: null },
    { member: "maya", name: "Maya Okafor", you: true, note, own: null },
  ],
};

/** A team without the app on its repo still has its standup. */
const withNotes = (standup: TeamStandup): OwnPlan => ({ id: standup.id, name: standup.name, cohort: standup.cohort, repo: true, plan: null, weeks: standup.weeks, week: standup.week, work: null, standup });

const meta = {
  title: "Pages/Standup",
  component: OwnPlanView,
  args: { frame: { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/team" }, tab: "weeks", teams: [withNotes(owls)] },
  parameters: { pathname: "/me/team/plan" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: put.install,
} satisfies Meta<typeof OwnPlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone else is the TPM. They read everything, and can write their own version. */
export const OnTheTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Ana Lima is the TPM this sprint and writes these/)).toBeVisible();
    await expect(canvas.getByText("Not filled in")).toBeVisible();
    await expect(canvas.queryByRole("form")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Write your own version" }));
    const own = within(canvas.getByRole("form", { name: "Standup note about you" }));
    await expect(own.getByRole("button", { name: /^Save/ })).toBeDisabled();
    await userEvent.type(own.getByRole("textbox", { name: "Did about you" }), "Drew the tables, and wrote down why.");
    await userEvent.click(own.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ teamId: "owls", week: 6, member: "maya", did: "Drew the tables, and wrote down why.", next: "", inTheWay: "", seen: null, standIn: false });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    // What Ana wrote is still there.
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
  },
};

/** The TPM isn't in class, so someone who's there writes. */
export const StandsIn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll write them" }));
    await expect(canvas.getByText(/You're writing for Ana Lima/)).toBeVisible();
    const ben = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" }));
    await userEvent.type(ben.getByRole("textbox", { name: "Next about Ben Cole" }), "Subway directions");
    await userEvent.click(ben.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ member: "ben", next: "Subway directions", standIn: true });
  },
};

/** The TPM has boxes for everyone. */
export const Tpm: Story = {
  args: { teams: [withNotes({ ...owls, tpm: { name: "Maya Okafor", you: true }, people: owls.people.map((person) => (person.you ? { ...person, note: null } : person)) })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("form")).toHaveLength(3);
    // What Ana wrote about themselves stays above the boxes.
    await expect(canvas.getByText("Ana Lima wrote this")).toBeVisible();
  },
};

export const NobodyIsTpm: Story = {
  args: { teams: [withNotes({ ...owls, tpm: null })] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/Nobody is TPM this sprint, so anyone on the team can write these/)).toBeVisible(),
};

/** The sprint is closed. Everyone reads, the TPM too. */
export const Closed: Story = {
  args: { teams: [withNotes({ ...owls, locked: true, tpm: { name: "Maya Okafor", you: true } })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This sprint is closed, so its notes can't change/)).toBeVisible();
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
    await expect(canvas.getByText("Not filled in")).toBeVisible();
    await expect(canvas.queryByRole("form")).toBeNull();
    await expect(canvas.queryByRole("button", { name: /Write your own version|TPM isn't here/ })).toBeNull();
  },
};

export const BeforeTheWeeksClass: Story = {
  args: { teams: [{ ...withNotes(owls), standup: null }] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText("You can write it down from an hour before class.")).toBeVisible(),
};
