import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { OwnPlanView } from "../../app/me/team/plan/plan-view";
import { Button } from "../../components/ui/button";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { TeamStandup } from "../../lib/standup/service";
import type { OwnPlan } from "../../lib/team-plan/service";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const sent = (at = 0) => JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[at]![1].body));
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
  sprint: 2,
  opens: null,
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
  beforeEach: () => {
    // A toast stays for the next story, and its Undo too.
    toast.dismiss();
    return put.install();
  },
} satisfies Meta<typeof OwnPlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone else is the TPM. They read everything, and can write their own version. */
export const OnTheTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Ana Lima is the TPM in Sprint 2 and writes these/)).toBeVisible();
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
    // The page doesn't have it yet, and there's nothing left to save.
    await waitFor(() => expect(own.getByRole("button", { name: /^Save/ })).toBeDisabled());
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
    await expect(canvas.getByText("Ana Lima wrote this on March 5")).toBeVisible();
  },
};

export const NobodyIsTpm: Story = {
  args: { teams: [withNotes({ ...owls, tpm: null })] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/Nobody is TPM in Sprint 2, so anyone on the team can write these/)).toBeVisible(),
};

/** Saving empty boxes takes a note away. It says so, and Undo puts it back. */
export const TakesANoteAway: Story = {
  args: { teams: [withNotes({ ...owls, tpm: { name: "Maya Okafor", you: true }, people: owls.people.map((person) => (person.member === "ben" ? { ...person, note } : person)) })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You're the TPM in Sprint 2, so you write these.", { exact: false })).toBeVisible();
    const form = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" }));
    for (const box of form.getAllByRole("textbox")) await userEvent.clear(box);
    await expect(form.getByText(/^Saving empty boxes takes the note away/)).toBeVisible();
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledTimes(2));
    await expect(sent()).toMatchObject({ member: "ben", did: "", seen: AT });
    await expect(sent(1)).toEqual({ teamId: "owls", week: 6, member: "ben", did: "Drew the tables.", next: "Search.", inTheWay: "Waits for a list of buildings.", seen: null, standIn: false });
    await waitFor(() => expect(form.getByRole("textbox", { name: "Did about Ben Cole" })).toHaveValue("Drew the tables."));
  },
};

/** The Undo isn't saved, so what they typed since stays in the boxes. */
export const AnUndoThatFails: Story = {
  args: TakesANoteAway.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" }));
    for (const box of form.getAllByRole("textbox")) await userEvent.clear(box);
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    const undo = await within(document.body).findByRole("button", { name: "Undo" });
    const did = form.getByRole("textbox", { name: "Did about Ben Cole" });
    await waitFor(() => expect(did).not.toHaveAttribute("readonly"));
    await userEvent.type(did, "Something new.");
    put.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Someone else wrote this meanwhile." }, 409));
    await userEvent.click(undo);
    await waitFor(() => expect(canvas.getByText("Nothing was saved")).toBeVisible());
    await expect(did).toHaveValue("Something new.");
  },
};

const opens = { week: 7, at: "2027-03-12T19:00:00.000Z", wait: 86_400_000 };

/** Before the next class, it says when that week opens, and which week this is. */
export const BeforeClass: Story = {
  args: { teams: [withNotes({ ...owls, opens })] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText("Week 7 opens Friday, March 12 at 2:00 PM. These are the notes from Week 6.")).toBeVisible(),
};

/** The new week opens by itself. */
export const OpensByItself: Story = {
  args: { teams: [withNotes({ ...owls, opens: { ...opens, wait: 0 } })] },
  play: async () => waitFor(() => expect(routerMock.refresh).toHaveBeenCalled(), { timeout: 4000 }),
};

/** Words that aren't saved keep the page on their week. */
export const StaysWhileTheyWrite: Story = {
  args: { teams: [withNotes({ ...owls, opens: { ...opens, wait: 1500 } })] },
  beforeEach: () => {
    const { href } = window.location;
    return () => window.history.replaceState(window.history.state, "", href);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Write your own version" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Did about you" }), "Search");
    await expect(await canvas.findByRole("link", { name: "open Week 7" }, { timeout: 5000 })).toHaveAttribute("href", "/me/team/plan?by=weeks&week=7");
    await expect(canvas.getByRole("textbox", { name: "Did about you" })).toHaveValue("Search");
    await expect(routerMock.refresh).not.toHaveBeenCalled();
    await expect(window.location.search).toBe("?by=weeks&week=6");
  },
};

const [LATER, LAST] = ["2027-03-05T20:20:00.000Z", "2027-03-05T20:21:00.000Z"];
const withBen = (ben: TeamStandup["people"][number]["note"]): TeamStandup => ({ ...owls, tpm: { name: "Maya Okafor", you: true }, people: owls.people.map((person) => (person.member === "ben" ? { ...person, note: ben } : person)) });
function LoadsAgain(args: ComponentProps<typeof OwnPlanView>) {
  const [times, setTimes] = useState(0);
  const versions = [note, { ...note, did: "Drew the tables with Cy.", at: LATER, by: "Cy Patel" }, { ...note, did: "Drew them again.", at: LAST, by: "Ana Lima" }];
  return (
    <>
      <Button onClick={() => setTimes(times + 1)}>Load again</Button>
      <OwnPlanView {...args} teams={[withNotes(withBen(versions[times]!))]} />
    </>
  );
}

/** Someone else saved a newer version while they typed. Their words stay until they pick one, and nothing goes over the newer one by mistake. */
export const SomeoneElseChangedIt: Story = {
  render: (args) => <LoadsAgain {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" }));
    const did = form.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.type(did, " Twice.");
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await expect(await form.findByText(/^Cy Patel changed this too/)).toBeVisible();
    await expect(form.getByText("Drew the tables with Cy.")).toBeVisible();
    await expect(did).toHaveValue("Drew the tables. Twice.");
    await expect(form.getByRole("button", { name: /^Save/ })).toBeDisabled();
    await userEvent.click(form.getByRole("button", { name: "Keep what I typed" }));
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ did: "Drew the tables. Twice.", seen: LATER });
  },
};

function GetsANote(args: ComponentProps<typeof OwnPlanView>) {
  const [mine, setMine] = useState<typeof note | null>(null);
  return (
    <>
      <Button onClick={() => setMine(note)}>Load again</Button>
      <OwnPlanView {...args} teams={[withNotes({ ...owls, people: owls.people.map((person) => (person.you ? { ...person, note: mine } : person)) })]} />
    </>
  );
}

/** The team writes something about them while they type their own version. Their boxes stay open, with their words. */
export const KeepsTheirOwnBoxes: Story = {
  render: (args) => <GetsANote {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Did about you" }), "Drew the tables, and wrote down why.");
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await expect(await canvas.findByText("Both stay, and yours is first.")).toBeVisible();
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Did about you" })).toHaveValue("Drew the tables, and wrote down why.");
  },
};

/** The page has what they saved before the answer comes. That's their own version, so there's nothing to pick. */
export const ThePageIsFaster: Story = {
  render: (args) => <LoadsAgain {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let answer = () => {};
    put.spy.mockImplementation(() => new Promise((resolve) => (answer = () => resolve(jsonResponse({ ok: true })))));
    const did = canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.clear(did);
    await userEvent.type(did, "Drew the tables with Cy.");
    await userEvent.click(within(canvas.getByRole("form", { name: "Standup note about Ben Cole" })).getByRole("button", { name: /^Save/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    answer();
    // It fades in.
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(canvas.queryByText(/changed this too/)).toBeNull();
  },
};

/** Theirs was saved and Ana wrote a newer one, and only then their answer comes. The boxes stay with the newest, so they can't save over it unseen. */
export const TheirAnswerComesLast: Story = {
  render: (args) => <LoadsAgain {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let answer = () => {};
    put.spy.mockImplementation(() => new Promise((resolve) => (answer = () => resolve(jsonResponse({ ok: true })))));
    const did = canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.clear(did);
    await userEvent.type(did, "Drew the tables with Cy.");
    const save = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" })).getByRole("button", { name: /^Save/ });
    await userEvent.click(save);
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await waitFor(() => expect(did).toHaveValue("Drew them again."));
    answer();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(did).toHaveValue("Drew them again.");
    await expect(save).toBeDisabled();
  },
};

/** An Undo was saved and Ana wrote a newer one, and only then its answer comes. */
export const AnUndoComesLast: Story = {
  render: (args) => <LoadsAgain {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = within(canvas.getByRole("form", { name: "Standup note about Ben Cole" }));
    for (const box of form.getAllByRole("textbox")) await userEvent.clear(box);
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    const undo = await within(document.body).findByRole("button", { name: "Undo" });
    let answer = () => {};
    put.spy.mockImplementation(() => new Promise((resolve) => (answer = () => resolve(jsonResponse({ ok: true })))));
    await userEvent.click(undo);
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    const did = form.getByRole("textbox", { name: "Did about Ben Cole" });
    await waitFor(() => expect(did).toHaveValue("Drew the tables with Cy."));
    answer();
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(did).toHaveValue("Drew the tables with Cy.");
  },
};

/** Boxes that nobody typed in just show the newest. */
export const ShowsTheNewest: Story = {
  render: (args) => <LoadsAgain {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Did about Ben Cole" })).toHaveValue("Drew the tables with Cy."));
    await expect(canvas.queryByText(/changed this too/)).toBeNull();
  },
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
