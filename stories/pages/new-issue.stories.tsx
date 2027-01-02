import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { NewIssueView } from "../../app/me/sprint/planning/new/new-issue-view";
import { Toaster } from "../../components/ui/sonner";
import type { NewIssuePage } from "../../lib/brainstorm/new-issue";
import type { PublishList, Row } from "../../lib/brainstorm/outgoing";
import type { DashboardPages } from "../../lib/dashboard/pages";
import { BRAINSTORM_HELP_NOTE } from "../../lib/homework/help-note";
import { URL } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const other = (number: number, title: string, team: string | null = null) => ({ key: `1#${number}`, title, url: `${URL}/issues/${number}`, team, here: false });
const page: NewIssuePage = { teamId: "owls", team: "Night Owls", form: `${URL}/issues/new`, others: [other(4, "Search by name"), other(7, "Search by campus"), other(12, "Noise data", "Day Larks")] };

const row: Row = { is: "new", title: "Filter by open outlets", url: null, does: ["In the Backlog, without a milestone", "Labels: type: feature, size: small"], text: "## Done when\n\nThe map shows only rooms with a free outlet.\n\nAdded on CTP's platform (5f0c1d2e3a4b5c6d)", before: null, result: { is: "waiting" } };
const waits: Row = { is: "link", title: "Filter by open outlets", url: null, does: ["Blocked by “Noise data”"], text: null, before: null, result: { is: "waiting" } };
const listOf = (...rows: Row[]): PublishList => ({ is: "list", id: "list", repo: "example-night-owls/study-map", rows, left: [], people: [] });
const became = (rows: Row[]) => jsonResponse({ is: "published", rows });
const done = { is: "done" as const, number: 40, url: `${URL}/issues/40` };

const post = createFetchStub(() => jsonResponse(listOf(row)));
const answers = (list: () => Response, press: () => Response = () => became([{ ...row, result: done }])) => post.spy.mockImplementation((async (_path: string, { method }: RequestInit) => (method === "POST" ? list() : press())) as never);
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);

const meta = {
  title: "Pages/New issue",
  component: NewIssueView,
  args: { frame: { pages, current: "/me/sprint" }, page, back: { href: "/me/sprint/planning", text: "Planning", called: "Planning" } },
  parameters: { pathname: "/me/sprint/planning/new" },
  beforeEach: () => { const undo = post.install(); answers(() => jsonResponse(listOf(row))); return undo; },
  decorators: [(Story) => <><Story /><Toaster /></>],
} satisfies Meta<typeof NewIssueView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await expect(canvas.getByText("Give it a title.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveFocus();
    await expect(post.spy).not.toHaveBeenCalled();
  },
};

/** They see exactly what goes to GitHub first, and one more press puts it there. */
export const AddsAnIssue: Story = {
  beforeEach: () => { answers(() => jsonResponse(listOf(row, waits)), () => became([{ ...row, result: done }, { ...waits, result: done }])); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Filter by open outlets");
    await userEvent.type(canvas.getByRole("textbox", { name: "Done when" }), "The map shows only rooms with a free outlet.");
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Size" }), "small");
    await userEvent.type(canvas.getByRole("combobox", { name: "Waits for" }), "Noise");
    await userEvent.click(await canvas.findByRole("option", { name: /Noise data/ }));
    await expect(within(canvas.getByRole("list", { name: "Waits for" })).getByText("Noise data (Day Larks)")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await expect(await canvas.findByRole("list", { name: "What goes to GitHub" })).toBeVisible();
    await expect(canvas.getByText("Anyone can read this")).toBeVisible();
    // The list is of these words, so they can't change under it.
    await expect(canvas.getByRole("textbox", { name: "Title" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Put it on GitHub" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/sprint/planning"));
    await expect(sent()).toEqual([
      ["/api/me/team-issues", "POST", { teamId: "owls", title: "Filter by open outlets", done: "The map shows only rooms with a free outlet.", size: "small", type: "type: feature", waitsFor: ["1#12"] }],
      ["/api/me/team-issues", "PUT", { list: "list" }],
    ]);
  },
};

/** A bug, and one that it waits for taken off again. */
export const ABug: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "The map is empty at night");
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Kind" }), "bug");
    for (const name of [/Noise data/, /Search by name/]) {
      await userEvent.type(canvas.getByRole("combobox", { name: "Waits for" }), name.source);
      await userEvent.click(await canvas.findByRole("option", { name }));
    }
    await userEvent.click(canvas.getByRole("button", { name: /Noise data/ }));
    await expect(within(canvas.getByRole("list", { name: "Waits for" })).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await waitFor(() => expect(sent()).toMatchObject([["/api/me/team-issues", "POST", { type: "type: bug", waitsFor: ["1#4"] }]]));
  },
};

/** They look at it and change something first. */
export const ChangesIt: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Filter by outlets");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Change it" }));
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Title" })).toHaveFocus());
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveValue("Filter by outlets");
    await expect(canvas.getByRole("button", { name: "Add to the Backlog" })).toBeVisible();
    await expect(sent().filter(([, method]) => method === "PUT")).toEqual([]);
  },
};

/** GitHub's answer got lost, so it may be there. Nobody sends it twice from here. */
export const MaybeThere: Story = {
  tags: ["!design-system"],
  beforeEach: () => { answers(() => jsonResponse(listOf(row)), () => became([{ ...row, result: { is: "unknown", note: "GitHub didn't say whether it did this. Look there before you try again." } }])); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Filter by open outlets");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Put it on GitHub" }));
    await expect(await canvas.findByText(/^Not sure\. GitHub didn't say/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Add to the Backlog" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Go to Planning" })).toHaveAttribute("href", "/me/sprint/planning");
    await expect(routerMock.push).not.toHaveBeenCalled();
  },
};

/** The platform's own answer got lost, so the issue may be there. */
export const LostTheConnection: Story = {
  tags: ["!design-system"],
  beforeEach: () => { answers(() => jsonResponse(listOf(row)), () => { throw new TypeError("The connection was lost."); }); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Filter by open outlets");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Put it on GitHub" }));
    await expect(await canvas.findByText(/^We lost the connection, so it may be on GitHub already/)).toHaveFocus();
    await expect(canvas.getByRole("link", { name: /^Look in the Backlog/ })).toHaveAttribute("href", "/me/sprint/planning?team=owls");
  },
};

/** Words that can't go out. What they typed stays. */
export const NotLikeThis: Story = {
  beforeEach: () => { answers(() => jsonResponse({ error: "conflict", message: "It has a link or a picture in it. Add that on GitHub." }, 409)); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Like www.example.com");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await expect(await canvas.findByText("It has a link or a picture in it. Add that on GitHub.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Title" })).toBeEnabled();
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveValue("Like www.example.com");
  },
};

/** Only whoever wrote it gets this, and nothing was saved. */
export const WhereToGetHelp: Story = {
  beforeEach: () => { answers(() => jsonResponse({ is: "help", help: BRAINSTORM_HELP_NOTE })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Something else");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the Backlog" }));
    await expect(await canvas.findByText(BRAINSTORM_HELP_NOTE)).toBeVisible();
    await expect(canvas.getByRole("link", { name: /^Add it on GitHub/ })).toHaveAttribute("href", `${URL}/issues/new`);
    await expect(canvas.queryByRole("list", { name: "What goes to GitHub" })).toBeNull();
  },
};
