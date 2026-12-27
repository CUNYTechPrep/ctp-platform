import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { FellowView } from "../../app/admin/badges/fellow-view";
import { Toaster } from "../../components/ui/sonner";
import { NO_FILTERS } from "../../lib/badges/filters";
import type { FellowToRead } from "../../lib/badges/service";
import type { Claims } from "../../lib/homework/entry";

const post = createFetchStub(() => jsonResponse({ ok: true }));

const first: Claims = {
  agents: { text: "I had the agent explain its plan first, and caught that it would have deleted a test.", link: "", turns: "Me: Tell me which files, and why.\nAgent: I'll remove the slow test.\nMe: Keep it. Make it faster instead." },
  execution: { text: "I finished the list of lost umbrellas, with tests for an empty list.", link: "https://example.com/pulls/12" },
  ownership: { text: "I told my team on Tuesday that the last part would slip.", link: "https://example.com/issues/7" },
  collaboration: { text: "My review found a button that did nothing on a phone.", link: "https://example.com/pulls/15" },
  kudos: { noOne: true, people: [] },
};
const third: Claims = { ...first, execution: { text: "Search works, and I wrote down what I left out.", link: "https://example.com/pulls/21" }, kudos: { noOne: false, people: [{ who: "Omar Reyes", helpedWith: "naming tables", now: "they say what they hold" }] } };

const maya: FellowToRead = {
  id: "maya",
  name: "Maya Okafor",
  githubLogin: "example-maya-okafor",
  roles: ["FELLOW"],
  badges: { level: 1, roles: ["DEVOPS"] },
  cohorts: ["C12"],
  tracks: ["WEB_DEV"],
  mine: true,
  entries: { of: 3, turnedIn: 2, missing: 1, excused: 1, section: "Friday 3:00 PM", last: 3 },
  weeks: [
    { week: 1, progress: "turned-in", due: null },
    { week: 2, progress: "past-due", due: null },
    { week: 3, progress: "turned-in-late", due: null },
    { week: 4, progress: "excused", due: null },
    { week: 5, progress: "started", due: null },
  ],
  semesters: [
    {
      semesterId: "spring",
      name: "C12, Spring",
      track: "Web development",
      entries: [{ submissionId: "e3", week: 3, claims: third }, { submissionId: "e1", week: 1, claims: first }],
      thanks: [{ submissionId: "o2", from: "Omar Reyes", week: 2, text: "Maya Okafor helped me with reading a failing test, and now I start from the first red line." }],
    },
  ],
  previous: null,
  next: { id: "omar", name: "Omar Reyes" },
};

const meta = {
  title: "Pages/Admin badges fellow",
  component: FellowView,
  args: { fellow: maya, filters: { ...NO_FILTERS, section: "friday" }, by: "part" },
  parameters: { pathname: "/admin/badges/maya" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: post.install,
} satisfies Meta<typeof FellowView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** All of one part together, the newest week first, so a claim can be read next to the ones before it. */
export const ByPart: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const weeks = within(canvas.getByRole("region", { name: "Execution" })).getAllByText(/^Week \d$/);
    await expect(weeks.map((week) => week.textContent)).toEqual(["Week 3", "Week 1"]);
    await expect(canvas.getByText("2 of 3 turned in, 1 excused.")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Who they helped" })).getByText("Omar Reyes:")).toBeVisible();
    // The filters stay on the way through the list.
    await expect(canvas.getByRole("link", { name: "Next: Omar Reyes" })).toHaveAttribute("href", "/admin/badges/omar?section=friday");
    await expect(canvas.getByRole("link", { name: "Back to badges" })).toHaveAttribute("href", "/admin/badges?section=friday");
  },
};

export const ByWeek: Story = { args: { by: "week" } };

/** One button for the next level. It asks first, and nothing is saved before that. */
export const MovesUpALevel: Story = {
  play: async ({ canvasElement }) => {
    const screen = within(document.body);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Move to FE2" }));
    await expect(await screen.findByRole("heading", { name: "Give Maya Okafor the FE2 badge?" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(post.spy).not.toHaveBeenCalled();

    await userEvent.click(within(canvasElement).getByRole("button", { name: "Move to FE2" }));
    // A level needs a few words about why, also from this button.
    await expect(await screen.findByRole("button", { name: "Give FE2" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Why?" }), "Led two reviews");
    await userEvent.click(screen.getByRole("button", { name: "Give FE2" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledOnce());
    await expect(JSON.parse(String((post.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body))).toEqual({ userId: "maya", change: { kind: "LEVEL", from: 1, to: 2 }, note: "Led two reviews" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

export const NothingYet: Story = { args: { fellow: { ...maya, badges: { level: 4, roles: [] }, entries: { ...maya.entries!, of: 0, turnedIn: 0, missing: 0, excused: 0, last: null }, weeks: [], semesters: [], next: null } } };

/** Someone who isn't a fellow anymore. Their level can only go back. */
export const FormerFellow: Story = {
  args: { path: "/teaching/badges", fellow: { ...maya, roles: ["ALUMNI"], badges: { level: 2, roles: [] }, entries: null, weeks: [], semesters: [] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button", { name: /^Move to/ })).toBeNull();
    await expect(within(canvasElement).getByRole("button", { name: "Change the badges of Maya Okafor" })).toBeVisible();
  },
};
