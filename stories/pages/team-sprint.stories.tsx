import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { OwnSprintView, SprintToReadView } from "../../app/me/team/plan/plan-view";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import { beforeClosing } from "../../lib/team-plan/sprint";
import type { TeamSprintPage } from "../../lib/team-plan/sprints";

const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];
const URL = "https://github.com/example-night-owls/study-map";
const feature = (number: number, title: string, week: number, more = {}) => ({ number, title, url: `${URL}/issues/${number}`, done: false, week, nobody: false, ...more });
const AT = "2027-03-05T21:00:00.000Z";
const owls: TeamSprintPage = {
  id: "owls", name: "Night Owls", cohort: "C12, Spring", sprints: [{ sprint: 3, closed: false }, { sprint: 2, closed: false }, { sprint: 1, closed: true }], sprint: 2, weeks: [5, 6], is: "now",
  tpm: { name: "Ana Lima", you: true },
  roles: [{ id: "TPM", name: "TPM", holder: "Ana Lima" }, { id: "DEVOPS", name: "DevOps", holder: "Ben Cole" }, { id: "SECURITY", name: "Security", holder: "Ana Lima" }, { id: "PLATFORM", name: "Platform", holder: null }],
  plan: { text: { goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "" }, at: AT, by: "Ana Lima" }, retro: null, tryNow: "Smaller pull requests, a review within a day.",
  work: { url: URL, features: [feature(4, "Search by name", 5, { done: true }), feature(5, "Sign-in errors", 5), feature(6, "Subway directions", 6, { nobody: true })], carried: [feature(3, "Quiet hours filter", 4)], noWeek: [feature(8, "Photos of a room", 0)], unseen: false },
  closed: null, open: { plan: true, retro: false }, before: [],
};
const ending: TeamSprintPage = { ...owls, open: { plan: false, retro: true }, is: "over", work: { ...owls.work!, carried: [], noWeek: [] }, before: beforeClosing({ left: 2, unwritten: [6], retro: false, next: { sprint: 3, goal: false, tpm: false } }) };
const closed: TeamSprintPage = { ...ending, retro: { text: { wentWell: "Pairing on search.", change: "Reviews waited too long.", tryNext: "Ask for a review in standup." }, at: AT, by: "Ana Lima" }, closed: { at: new Date(AT), by: "Ana Lima", features: { all: 3, done: 1, left: [5, 6] } }, open: { plan: false, retro: false } };
const post = createFetchStub(() => jsonResponse({ ok: true }));
const late = createFetchStub(() => jsonResponse({ error: "conflict", message: "Someone else changed this since you opened the page. It shows the latest now." }, 409));
const signedOut = createFetchStub(() => jsonResponse({ error: "unauthorized", message: "Sign in first." }, 401));
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);

const meta = {
  title: "Pages/Team sprint",
  component: OwnSprintView,
  args: { frame: { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/team" }, teams: [owls] },
  parameters: { pathname: "/me/team/plan" },
  beforeEach: post.install,
  decorators: [(Story) => <><Story /><Toaster /></>],
} satisfies Meta<typeof OwnSprintView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The TPM plans, with what GitHub says below the boxes. */
export const Planning: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Sprint 2" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByText(/Smaller pull requests/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Still open from before" })).getByText("Was due in Week 4")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Nobody has these yet" })).getAllByRole("listitem")).toHaveLength(1);
    await expect(canvas.queryByRole("form", { name: "Retro of Sprint 2" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Save the plan" })).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Save the plan" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: { goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "The buildings" }, seen: AT, standIn: false }]]));
  },
};

/** Everyone else reads it, and can do it when the TPM isn't there. */
export const SomeoneElse: Story = {
  args: { teams: [{ ...owls, tpm: { name: "Ana Lima", you: false } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll do it" }));
    await expect(canvas.getByText(/You're doing this for Ana Lima/)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toHaveValue("Search works for every campus.");
  },
};

/** The end of a sprint: the retro, what to look at, and a question before it closes. */
export const Closing: Story = {
  args: { teams: [ending] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("form", { name: "Retro of Sprint 2" })).toBeVisible();
    await expect(canvas.queryByRole("form", { name: "Plan of Sprint 2" })).toBeNull();
    await expect(canvas.getByText(/2 features aren't done/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Close Sprint 2" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/The retro is empty/)).toBeVisible());
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Close it" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "POST", { teamId: "owls", sprint: 2, standIn: false }]]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

export const ChangedMeanwhile: Story = {
  args: { teams: [ending] },
  beforeEach: late.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const address = spyOn(window.history, "replaceState").mockImplementation(() => {});
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(within(document.body).getByText(/Someone else changed this/)).toBeVisible());
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    // It stays on this sprint, also when a teammate closed it and the next one would open.
    await expect(address).toHaveBeenLastCalledWith(window.history.state, "", "/me/team/plan?by=sprint&sprint=2");
    address.mockRestore();
  },
};

/** Signed out since the page opened. It stays as it is, so what's typed isn't lost. */
export const NotSaved: Story = {
  args: { teams: [ending] },
  beforeEach: signedOut.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    routerMock.refresh.mockClear();
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(within(document.body).getByText("Sign in first.")).toBeVisible());
    await waitFor(() => expect(canvas.getByRole("button", { name: "Save the retro" })).toBeEnabled());
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

const theirs = { text: { wentWell: "The new map.", change: "", tryNext: "" }, at: "2027-03-19T20:30:00.000Z", by: "Ben Cole" };
/** The page gets something newer, like it does after a save or when someone comes back to it. */
function Newer({ teams, next, frame }: { teams: TeamSprintPage[]; next: TeamSprintPage; frame: Parameters<typeof OwnSprintView>[0]["frame"] }) {
  const [now, setNow] = useState(teams);
  return (
    <>
      <button type="button" onClick={() => setNow([next])}>The page gets newer</button>
      <OwnSprintView frame={frame} teams={now} />
    </>
  );
}

/** Typed words aren't lost: not when a teammate saves first, not by closing the sprint, and not by leaving without a question. */
export const TypedAndNotSaved: Story = {
  args: { teams: [ending] },
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={{ ...ending, retro: theirs }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Sprint 3" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    await userEvent.click(canvas.getByRole("button", { name: "Close Sprint 2" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("heading", { name: "Save the retro first" })).toBeVisible());
    await expect(dialog.queryByRole("button", { name: "Close it" })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Ben Cole saved this retro while you were typing.");
    await expect(canvas.getByText("The new map.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    await expect(canvas.queryByRole("button", { name: "Save the retro" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Keep what I typed" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save the retro" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", expect.objectContaining({ part: "retro", seen: theirs.at, text: { wentWell: "Pairing", change: "", tryNext: "" } })]]));
  },
};

/** The sprint was closed while someone typed. Their words stay on the page, to copy. */
export const ClosedWhileTyping: Story = {
  args: { teams: [ending] },
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={closed} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "What went well" }), "Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByText(/Copy it from here/)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "What went well" })).toHaveValue("Pairing");
    await userEvent.click(canvas.getByRole("button", { name: "Drop what I typed" }));
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

/** What's typed about one sprint stays out of the next one's boxes. */
export const AnotherSprint: Story = {
  render: ({ frame, teams }) => <Newer frame={frame} teams={teams} next={{ ...owls, sprint: 3, weeks: [7, 8], is: "ahead", plan: null }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("form", { name: "Plan of Sprint 3" })).toBeVisible();
    for (const box of canvas.getAllByRole("textbox")) await expect(box).toHaveValue("");
  },
};

export const Closed: Story = {
  args: { teams: [closed] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ana Lima closed it on March 5, with 1 of 3 features done. Left: #5 and #6.")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.queryByRole("button", { name: /again/ })).toBeNull();
  },
};

/** Before anything is planned, for a team without a TPM or a repo. */
export const NothingYet: Story = { args: { teams: [{ ...owls, sprint: 1, weeks: [3, 4], is: "ahead", sprints: [{ sprint: 1, closed: false }], tpm: null, plan: null, tryNow: null, work: null, roles: owls.roles.map((role) => ({ ...role, holder: null })) }] } };

/** For a TA or an instructor, who only read. The staff of the track can also open a closed one again. */
export const ForStaff: Story = {
  render: ({ frame }) => <SprintToReadView frame={frame} team={{ ...closed, reopens: true }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Open Sprint 2 again" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/teams/reopen-sprint", "POST", { teamId: "owls", sprint: 2 }]]));
  },
};
export const ForATeacher: Story = {
  render: ({ frame }) => <SprintToReadView frame={frame} team={{ ...closed, reopens: false }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button", { name: /again/ })).toBeNull();
  },
};
