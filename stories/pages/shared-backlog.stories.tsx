import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { SharedIssuesPage } from "../../app/me/sprint/planning/planning-steps";
import { Toaster } from "../../components/ui/sonner";
import type { PublishList, Row } from "../../lib/brainstorm/outgoing";
import type { SharedIssue, SharedPage } from "../../lib/brainstorm/shared";
import { teamOf } from "../own-plan-view";
import { planning } from "../sprint-data";

const REPO = "https://github.com/example-ctp/campus-app";
const [owls, larks, birds] = [{ id: "owls", name: "Night Owls" }, { id: "larks", name: "Day Larks" }, { id: "birds", name: "Early Birds" }];
const issue = (number: number, title: string, team: typeof owls | null, size: SharedIssue["size"] = null, who: SharedIssue["who"] = { names: [], more: false }): SharedIssue => ({ number, title, url: `${REPO}/issues/${number}`, size, teams: team ? [team] : [], who, free: team === null, moves: false });
const shared: SharedPage = {
  teamId: "owls", team: "Night Owls", teams: [owls, larks, birds], url: `${REPO}/issues`, more: 2,
  nobody: [issue(40, "Saved rooms", null, "medium"), issue(45, "Broken link on the help page", null, "small"), issue(35, "Hours of every campus", larks, "small"), issue(36, "Rooms from the city's open data", birds, "medium"), issue(24, "Offline map", owls, "large")],
  someone: [issue(20, "Noise data", larks, "large", { names: ["kofi-adu"], more: false }), issue(37, "Sign in with a school email", birds, "large", { names: ["noor-haddad"], more: true }), issue(3, "Quiet hours filter", owls, "medium", { names: ["bencole-builds-maps-for-every-campus"], more: false }), issue(26, "Save a place", owls, null, { names: [], more: true })],
};
const row: Row = { is: "take", title: "Saved rooms", url: `${REPO}/issues/40`, does: ["Label: module: owls", "Assigned to Ana Lima"], text: null, before: null, result: { is: "waiting" } };
const list: PublishList = { is: "list", id: "list", repo: "example-ctp/campus-app", rows: [row], left: [], people: ["Ana Lima"] };
const post = createFetchStub(() => jsonResponse(list));
const answers = (press: () => Response, look: () => Response = () => jsonResponse(list)) => post.spy.mockImplementation((async (_path: string, { method }: RequestInit) => (method === "POST" ? look() : press())) as never);
const became = (result: Row["result"]) => () => jsonResponse({ is: "published", rows: [{ ...row, result }] });
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);
const rowsOf = (canvas: ReturnType<typeof within>, name: string) => within(canvas.getByRole("table", { name })).getAllByRole("row").slice(1).map((one) => one.textContent);
const dialog = async () => {
  const box = await within(document.body).findByRole("dialog");
  // It fades in.
  await waitFor(() => expect(getComputedStyle(box).opacity).toBe("1"));
  return within(box);
};

const meta = {
  title: "Pages/Shared backlog",
  component: SharedIssuesPage,
  args: { frame: { pages: [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }], current: "/me/sprint" }, teams: [{ id: "owls", name: "Night Owls" }], team: teamOf(planning), sprint: planning, shares: true, shared, takes: true },
  parameters: { pathname: "/me/sprint/planning/all-teams" },
  beforeEach: () => { const undo = post.install(); answers(became({ is: "done", number: 40 })); return undo; },
  decorators: [(Story) => <><Story /><Toaster /></>],
} satisfies Meta<typeof SharedIssuesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What a team can take is on top. The others are a team's, and it says which, and who has one. */
export const AllTeams: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(rowsOf(canvas, "Nobody has it")).toEqual(["Saved rooms #40No team yetMediumTake it: Saved rooms", "Broken link on the help page #45No team yetSmallTake it: Broken link on the help page", "Hours of every campus #35Day LarksSmallHours of every campus #35: Ask them first", "Rooms from the city's open data #36Early BirdsMediumRooms from the city's open data #36: Ask them first", "Offline map #24Night OwlsLargeOffline map #24: Yours"]);
    await expect(rowsOf(canvas, "Someone has it")).toEqual(["Noise data #20Day Larkskofi-aduLarge", "Sign in with a school email #37Early Birdsnoor-haddad and someone elseLarge", "Quiet hours filter #3Night Owlsbencole-builds-maps-for-every-campusMedium", "Save a place #26Night OwlsSomeone elseNo size"]);
    await expect(canvas.getByText("4 issues. To help with one, ask the person who has it.")).toBeVisible();
    await expect(within(canvas.getByRole("navigation", { name: "Pages of the sprint" })).getByRole("link", { name: "Shared issues" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByText(/They see which issues you have, too\./)).toBeVisible();
    await expect(canvas.getByText(/2 more have no team that we know/)).toBeVisible();
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Team" }), "Day Larks");
    await expect(rowsOf(canvas, "Nobody has it")).toHaveLength(1);
    // Nothing of theirs can be taken, so it doesn't say so.
    await expect(canvas.getByText("1 issue. To help another team with one, ask them first.")).toBeVisible();
    await expect(rowsOf(canvas, "Someone has it")).toEqual(["Noise data #20Day Larkskofi-aduLarge"]);
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Team" }), "All 3 teams");
  },
};

/** They see what changes on GitHub first. */
export const TakesOne: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Take it.*Saved rooms$/ }));
    const asks = await dialog();
    await expect(await asks.findByRole("list", { name: "What changes on GitHub" })).toHaveTextContent("Label: module: owlsAssigned to Ana Lima");
    await expect(asks.getByText("It goes to the Backlog of Night Owls, with your name on it.")).toBeVisible();
    await expect(asks.getByText("The repo is public, so anyone can read that.")).toBeVisible();
    await expect(sent()).toEqual([["/api/me/team-issues/take", "POST", { teamId: "owls", number: 40 }]]);
  },
};

export const TookIt: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Take it.*Saved rooms$/ }));
    const asks = await dialog();
    await asks.findByRole("list", { name: "What changes on GitHub" });
    await userEvent.click(asks.getByRole("button", { name: "Take it" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(sent().at(-1)).toEqual(["/api/me/team-issues", "PUT", { list: "list" }]);
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** Early Birds build the same app, and nobody started this one. */
const theirs = { ...shared, nobody: shared.nobody.map((one) => ({ ...one, moves: one.number === 36 })) };
const moves: Row = { is: "take", title: "Rooms from the city's open data", url: `${REPO}/issues/36`, does: ["Label: module: owls", "Takes the label module: birds off it", "Assigned to Ana Lima"], text: null, before: null, from: "Early Birds", waits: ["Tell me when a room is free"], result: { is: "waiting" } };
/** They see which label comes off, and that the other team sees it. */
export const FromAnotherTeam: Story = {
  args: { shared: theirs },
  beforeEach: () => { answers(became({ is: "done", number: 36 }), () => jsonResponse({ ...list, rows: [moves] })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/or one that another team didn't start\. On the others, talk to that team first/)).toBeVisible();
    await expect(rowsOf(canvas, "Nobody has it")[2]).toMatch(/Ask them first$/);
    await userEvent.click(canvas.getByRole("button", { name: /^Take it.*open data$/ }));
    const asks = await dialog();
    await expect(asks.getByText("Take “Rooms from the city's open data” from Early Birds?")).toBeVisible();
    await expect(await asks.findByRole("list", { name: "What changes on GitHub" })).toHaveTextContent("Label: module: owlsTakes the label module: birds off itAssigned to Ana Lima");
    await expect(asks.getByText("It moves to the Backlog of Night Owls, with your name on it. Early Birds see that your team took it, and that you have it.")).toBeVisible();
    await expect(asks.getByText("Early Birds wait for it with “Tell me when a room is free”. Tell them when you'll have it done.")).toBeVisible();
  },
};

/** They never signed in with GitHub, so it gets no name, and it doesn't say that they have it. */
export const WithoutAGitHubName: Story = {
  tags: ["!design-system"],
  args: { shared: theirs },
  beforeEach: () => { answers(became({ is: "done", number: 36 }), () => jsonResponse({ ...list, rows: [{ ...moves, does: moves.does.slice(0, 2) }], people: [] })); },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Take it.*open data$/ }));
    const asks = await dialog();
    await asks.findByRole("list", { name: "What changes on GitHub" });
    await expect(asks.getByText("It moves to the Backlog of Night Owls. Early Birds see that your team took it.")).toBeVisible();
  },
};

/** Another team was first. */
export const TooLate: Story = {
  beforeEach: () => { answers(became({ is: "skipped", note: "A team has it already." })); },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Take it.*Saved rooms$/ }));
    const asks = await dialog();
    await asks.findByRole("list", { name: "What changes on GitHub" });
    await userEvent.click(asks.getByRole("button", { name: "Take it" }));
    await expect(await asks.findByText("Nothing changed. A team has it already.")).toBeVisible();
    await expect(asks.queryByRole("button", { name: "Take it" })).toBeNull();
  },
};

/** It isn't free anymore, so there's nothing to press. */
export const NotFree: Story = {
  tags: ["!design-system"],
  beforeEach: () => { answers(became({ is: "done" }), () => jsonResponse({ error: "conflict", message: "Someone has it already." }, 409)); },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Take it.*Saved rooms$/ }));
    const asks = await dialog();
    await expect(await asks.findByText("Someone has it already.")).toBeVisible();
    await userEvent.click(asks.getByRole("button", { name: "Back to the list" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    // The keyboard goes on where it was.
    await waitFor(() => expect(within(canvasElement).getByRole("button", { name: /^Take it.*Saved rooms$/ })).toHaveFocus());
  },
};

/** Without the app's key, or for a team without a label of its own, everything is there to read. */
export const OnlyReads: Story = {
  args: { takes: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: /Take it/ })).toBeNull();
    await expect(rowsOf(canvas, "Nobody has it")[0]).toBe("Saved rooms #40No team yetMediumFree");
  },
};

export const NothingOpen: Story = {
  tags: ["!design-system"],
  args: { shared: { ...shared, nobody: [], someone: [], more: 0 } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Nobody has an open issue yet.")).toBeVisible();
  },
};
