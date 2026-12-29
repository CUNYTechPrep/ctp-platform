import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { BrainstormView } from "../../app/me/team/brainstorm/brainstorm-view";
import { Toaster } from "../../components/ui/sonner";
import type { Brainstorm, DraftIssue, Issue, Reply } from "../../lib/brainstorm/shapes";
import type { DashboardPages } from "../../lib/dashboard/pages";

const reply = (body: Reply) => async () => jsonResponse(body);
const send = createFetchStub(() => jsonResponse({}));
const calls = () => (send.spy.mock.calls as unknown as [string, RequestInit][]).map(([, { body }]) => JSON.parse(String(body)));
const pages: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "All teams" }];
const issue = (number: number, title: string, team: string | null = null): Issue => ({ key: `r#${number}`, number, title, url: `https://github.com/example/map/issues/${number}`, team, open: true });
const draft = (title: string, more: Partial<DraftIssue> = {}): DraftIssue => ({ title, done: "Someone types a campus and sees only its places.", week: 8, labels: ["type: feature"], blockedBy: [], ...more });
const answered = (drafts: DraftIssue[] = [], say = "Start with one campus. Who would try it first?"): Reply => ({ ai: "answered", say, drafts, left: 11 });

const owls: Brainstorm = {
  id: "owls",
  name: "Night Owls",
  northStar: "Students without a quiet home find a place to study within ten minutes.",
  repoUrl: "https://github.com/example/map",
  hasIssues: true,
  issues: [issue(8, "Place details"), issue(12, "Search the spots by campus"), issue(3, "Send readings to the map", "Day Larks")],
  labels: [],
  weeks: [{ week: 7, due: "2027-03-12T20:00:00.000Z" }, { week: 8, due: "2027-03-19T20:00:00.000Z" }],
  left: 12,
  shares: ["Day Larks"],
};

function Own({ page }: { page: Brainstorm }) {
  return (
    <>
      <BrainstormView frame={{ pages, current: "/me/team" }} teams={[{ id: page.id, name: page.name }]} page={page} />
      <Toaster />
    </>
  );
}

const meta = { title: "Pages/Brainstorm", component: Own, parameters: { layout: "fullscreen", nextjs: { appDirectory: true } }, args: { page: owls }, beforeEach: () => send.install() } satisfies Meta<typeof Own>;
export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const say = async (canvas: Canvas, text: string) => {
  await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), text);
  await userEvent.click(canvas.getByRole("button", { name: "Send" }));
};

export const Fresh: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/find a place to study within ten minutes/)).toBeVisible();
    await expect(canvas.getByText(/Nothing you say is saved/)).toBeVisible();
    await expect(canvas.queryByRole("list", { name: "Messages" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Start over" })).toBeNull();
  },
};
export const NoNorthStarOrIssues: Story = { args: { page: { ...owls, northStar: "", hasIssues: false, issues: [], repoUrl: null, shares: [] } } };

/** Each question brings the session along, and a draft in the answer shows up under Drafts. */
export const TalksItThrough: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply(answered([draft("Search spots by campus", { blockedBy: [issue(3, "Send readings to the map", "Day Larks")] })])));
    await say(canvas, "People ask for a search");
    const drafts = within(canvas.getByRole("region", { name: "Drafts" }));
    await waitFor(() => expect(drafts.getByRole("heading", { level: 3, name: "Search spots by campus" })).toBeVisible());
    await expect(canvas.getByRole("status")).toHaveTextContent("There's a new draft under Drafts.");
    await expect(drafts.getByText(/issue like it already/)).toBeVisible();
    const link = drafts.getByRole("link", { name: /^Open on GitHub/ });
    await expect(new URL(link.getAttribute("href")!).searchParams.get("title")).toBe("Search spots by campus");
    await say(canvas, "Only one campus");
    await waitFor(() => expect(calls()).toHaveLength(2));
    await expect(calls()[1]).toEqual({ teamId: "owls", messages: [{ fromAi: false, text: "People ask for a search" }, { fromAi: true, text: "Start with one campus. Who would try it first?" }, { fromAi: false, text: "Only one campus" }], drafts: ["Search spots by campus"] });
    await waitFor(() => expect(canvas.getByText("11 answers left today, for the whole team")).toBeVisible());
  },
};
export const StartsOver: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply(answered([draft("Dark map")])));
    await say(canvas, "Colors at night");
    await waitFor(() => expect(canvas.getByText("Colors at night")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Start over" }));
    await waitFor(() => expect(canvas.queryByText("Colors at night")).toBeNull());
    await expect(canvas.queryByRole("heading", { name: "Dark map" })).toBeNull();
    // Starting over gives no new answers.
    await expect(canvas.getByText("11 answers left today, for the whole team")).toBeVisible();
  },
};
export const KeepsWhatWasTyped: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply({ ai: "no answer", left: 12 }));
    await say(canvas, "Hello");
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("The AI didn't answer."));
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("Hello");
    await expect(canvas.queryByRole("list", { name: "Messages" })).toBeNull();
  },
};
/** That message leaves the page, so a later question doesn't bring it along. */
export const ShowsWhereToGetHelp: Story = {
  play: async ({ canvas }) => {
    send.spy.mockImplementation(reply({ ai: "help", help: "You can call or text 988 at any hour." }));
    await say(canvas, "Something hard");
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("988"));
    await expect(canvas.getByRole("textbox", { name: "Your message" })).toHaveValue("");
    await expect(canvas.queryByText("Something hard")).toBeNull();
  },
};
export const NoAnswersLeft: Story = {
  args: { page: { ...owls, left: 0 } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No answers left today.")).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Your message" }), "Still here");
    await expect(canvas.getByRole("button", { name: "Send" })).toBeDisabled();
  },
};

export const WritesADraft: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Write a draft" }));
    const form = within(canvas.getByRole("form", { name: "Write a draft" }));
    await userEvent.type(form.getByLabelText("Title"), "Show the noise now");
    await userEvent.type(form.getByLabelText("Done when"), "A place has its newest number.");
    await userEvent.selectOptions(form.getByLabelText("Week"), "8");
    await userEvent.type(form.getByRole("combobox", { name: "Blocked by" }), "readings");
    await userEvent.click(await within(document.body).findByRole("option", { name: /Send readings/ }));
    await userEvent.click(form.getByRole("button", { name: "Done" }));
    const link = canvas.getByRole("link", { name: /^Open on GitHub/ });
    const fields = new URL(link.getAttribute("href")!).searchParams;
    await expect(fields.get("milestone")).toBe("Week 8");
    await expect(fields.get("body")).toContain("Blocked by example/map#3");
    // It isn't sent anywhere.
    await expect(calls()).toEqual([]);
    await userEvent.click(canvas.getByRole("button", { name: /^Remove/ }));
    await expect(canvas.getByText(/^None yet/)).toBeVisible();
  },
};
