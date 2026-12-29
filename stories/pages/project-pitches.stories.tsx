import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { ProjectsView } from "../../app/teaching/projects/projects-view";
import { PicksView } from "../../app/teaching/projects/picks/[id]/picks-view";
import { PitchAndVote } from "../../components/pitches/pitch-and-vote";
import type { ListChange, PersonsPicks, PicksPage, PitchPage, ProjectsPage } from "../../lib/pitches/rules";

const PITCHES = "2027-02-01T22:00:00.000Z";
const VOTES = "2027-02-03T22:00:00.000Z";
const SAVED = "2027-01-30T18:00:00.000Z";
const lunch = { id: "lunch", title: "Leftover lunch", by: "Ana Lima", problem: "My office throws food away after every meeting.", audience: "Anyone who works in a big building", canDo: ["Post what's left, with a photo", "See what's near them", "Say that it's gone"], solo: false, lookingFor: "Someone who likes design" };
const laundry = { id: "laundry", title: "Laundry line", by: "Bo Chen", problem: "Nobody knows when a machine is free.", audience: "Neighbors who share a laundry room", canDo: ["See which machines are free", "Get a message when theirs is done", "Report a broken one"], solo: true, lookingFor: "" };
const lines = [{ id: "platform", title: "Platform team", about: "Build a part of this platform." }, { id: "prep", title: "Interview prep", about: "" }];
const page: PitchPage = { pitches: { until: PITCHES, open: true }, votes: { until: VOTES, open: true }, own: null, vote: null, others: [{ ...lunch, changed: false }, { ...laundry, changed: false }], lines, start: null };
const vote: NonNullable<PitchPage["vote"]> = { first: "pitch:lunch", second: "choice:prep", reason: "I see this at my job every week.", teammates: "", work: ["BACK_END"], credit: "YES", updatedAt: SAVED };
const { by: _by, ...ownWords } = laundry;
const own: NonNullable<PitchPage["own"]> = { ...ownWords, updatedAt: SAVED };

const api = createFetchStub(() => jsonResponse({}));
const calls = () => (api.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> }));
/** Answers like the server does: with the page as it is now. */
const saving = (first: PitchPage) => () => {
  let now = first;
  const stop = api.install();
  api.spy.mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body)) as { pitch?: object | null; vote?: object };
    if (String(url).endsWith("/pitch")) now = { ...now, own: body.pitch ? ({ ...body.pitch, id: "mine", updatedAt: SAVED } as PitchPage["own"]) : null };
    else now = { ...now, vote: { ...body.vote, updatedAt: SAVED } as PitchPage["vote"] };
    return jsonResponse({ page: now });
  });
  return stop;
};

const meta = { title: "Pages/Project pitches", component: PitchAndVote, args: { itemId: "projects", userId: "maya", first: page, excuse: null }, parameters: { pathname: "/homework/week/1/project-pitches" }, beforeEach: saving(page) } satisfies Meta<typeof PitchAndVote>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Picks from one of the selects. Its list opens over the page. */
async function pick(canvas: ReturnType<typeof within>, label: string | RegExp, option: string) {
  await userEvent.click(canvas.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

/** Someone who hasn't done either. Each thing that's missing is named under its own box. */
export const Voting: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/A first choice isn't promised/)).toBeVisible();
    await expect(canvas.getByText("Pitched by Ana Lima")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(canvas.getByRole("combobox", { name: "Your first choice" })).toHaveAccessibleDescription("Pick one.");
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Your first choice" })).toHaveFocus());
    await expect(canvas.getByText("Pick at least one.")).toBeVisible();

    await pick(canvas, "Your first choice", "Leftover lunch, by Ana Lima");
    await userEvent.click(canvas.getByRole("combobox", { name: "Your second choice" }));
    // What's first can't be second too.
    await expect(screen.queryByRole("option", { name: "Leftover lunch, by Ana Lima" })).toBeNull();
    await userEvent.click(await screen.findByRole("option", { name: "Platform team" }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "It happens at my job.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("radio", { name: "Not sure yet" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(canvas.getByText(/You voted, so this is turned in/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
    await expect(calls()).toEqual([{ url: "/api/homework/items/projects/vote", body: { openedBy: "maya", expected: null, vote: { first: "pitch:lunch", second: "choice:platform", reason: "It happens at my job.", teammates: "", work: ["FRONT_END"], credit: "NOT_SURE" } } }]);
  },
};

/** A new pitch starts with what they wrote before. After it they can vote for one backup. */
export const Pitching: Story = {
  args: { first: { ...page, start: { title: "Your idea", body: "My aunt writes every repair on paper." } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const form = within(canvas.getByRole("form", { name: "Your pitch" }));
    await expect(form.getByRole("textbox", { name: "The problem" })).toHaveValue("My aunt writes every repair on paper.");
    await userEvent.click(form.getByRole("button", { name: "Turn in my pitch" }));
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveAccessibleDescription("Give it a title.");
    await waitFor(() => expect(form.getByRole("textbox", { name: "Title" })).toHaveFocus());
    await expect(calls()).toEqual([]);

    await userEvent.type(form.getByRole("textbox", { name: "Title" }), "Repair shop");
    await userEvent.type(form.getByRole("textbox", { name: "Who it's for" }), "Small shops");
    for (const [index, thing] of ["Add a job", "Look one up", "Say it's done"].entries()) await userEvent.type(form.getByRole("textbox", { name: `Thing ${index + 1}` }), thing);
    await userEvent.click(form.getByRole("switch", { name: "I want to build this alone" }));
    await expect(form.queryByRole("textbox", { name: "Who you're looking for" })).toBeNull();
    await userEvent.click(form.getByRole("button", { name: "Turn in my pitch" }));
    await expect(await canvas.findByText("Your pitch is saved.")).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Your backup, in case your pitch isn't picked" })).toBeVisible();
    await expect(canvas.queryByRole("combobox", { name: "Your second choice" })).toBeNull();
    await expect(form.getByRole("button", { name: "Save my changes" })).toBeDisabled();
    await expect(calls()[0]!.body).toMatchObject({ expected: null, pitch: { title: "Repair shop", solo: true, lookingFor: "", canDo: ["Add a job", "Look one up", "Say it's done"] } });
  },
};

export const Withdrawing: Story = {
  args: { first: { ...page, own, others: page.others.slice(0, 1) } },
  beforeEach: saving({ ...page, own, others: page.others.slice(0, 1) }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Withdraw your pitch?" }));
    await waitFor(() => expect(dialog.getByText(/this homework won't be turned in anymore/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. This homework isn't turned in anymore.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
    await expect(calls()[0]!.body).toEqual({ openedBy: "maya", expected: SAVED, pitch: null });
  },
};

/** A pitch they voted for changed, and their second choice is gone. */
export const PickIsGone: Story = {
  args: { first: { ...page, vote: { ...vote, second: "pitch:withdrawn" }, others: [{ ...lunch, changed: true }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Changed since you voted for it")).toBeVisible();
    await expect(canvas.getByText(/Something you picked isn't on the list anymore/)).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Your second choice" })).toHaveTextContent("Pick one");
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(canvas.getByText("Pick a second choice too.")).toBeVisible();
  },
};

/** Another tab saved a newer vote. What they have here stays, so they can copy it. */
export const TwoTabs: Story = {
  args: { first: { ...page, vote } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message, page: { ...page, vote: { ...vote, reason: "From the other tab", updatedAt: VOTES } } }, 409));
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await userEvent.type(why, " Really.");
    for (const time of [1, 2]) {
      await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
      await waitFor(() => expect(calls()).toHaveLength(time));
      await expect(await canvas.findByRole("alert")).toHaveTextContent(message);
    }
    await expect(why).toHaveValue("I see this at my job every week. Really.");
    // Trying again doesn't save over the other tab.
    await expect(calls().map(({ body }) => body.expected)).toEqual([SAVED, SAVED]);
  },
};

export const OnlyVotesOpen: Story = {
  args: { first: { ...page, pitches: { until: PITCHES, open: false }, own } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("form", { name: "Your pitch" })).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Laundry line", level: 3 })).toBeVisible();
    await expect(canvas.getByRole("form", { name: "Your vote" })).toBeVisible();
  },
};

/** Votes closed while the page was open. What they typed can still be copied. */
export const ClosingWhileOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const closed = { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } };
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Votes are closed in your section now, so this wasn't saved.", page: closed }, 409));
    await pick(canvas, "Your first choice", "Platform team");
    await pick(canvas, "Your second choice", "Interview prep");
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "I like it.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "AI features" }));
    await userEvent.click(canvas.getByRole("radio", { name: "No" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Votes are closed");
    await expect(canvas.getByRole("textbox", { name: "Why your first choice?" })).toHaveValue("I like it.");
    await expect(canvas.queryByRole("button", { name: "Turn in my vote" })).toBeNull();
  },
};

export const Closed: Story = { args: { first: { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false }, vote } } };
export const ClosedWithNothing: Story = { args: { first: { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } } } };
/** Before anyone pitched, and before the instructor filled the list. */
export const NothingYet: Story = { args: { first: { ...page, others: [], lines: [], pitches: { until: null, open: true }, votes: { until: null, open: true } } } };

export const ForATa: Story = {
  args: { looking: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("form")).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Your vote" })).toBeNull();
  },
};

// --- The instructor's list ---------------------------------------------------------

const sections = [{ slug: "friday", name: "Friday 3:00 PM" }, { slug: "tuesday", name: "Tuesday 6:00 PM" }];
const projects: ProjectsPage = {
  section: { id: "friday", name: "Friday 3:00 PM", slug: "friday" },
  mayChange: true,
  picksHref: "/teaching/projects/picks/friday",
  item: { title: "Pitch or vote for a project", week: 1, slug: "project-pitches", out: true },
  dates: { pitches: PITCHES, votes: VOTES, set: true, clocks: { pitches: "2027-02-01T17:00", votes: "2027-02-03T17:00" } },
  lines: [
    { ...lines[0]!, hidden: false, updatedAt: SAVED, pickedBy: [{ name: "Cy Patel", rank: 1, away: false }, { name: "Dee Moss", rank: 2, away: true }] },
    { ...lines[1]!, hidden: true, updatedAt: SAVED, pickedBy: [] },
  ],
  pitches: [lunch, laundry],
  copyFrom: [],
};
const changes = () => calls().map(({ body }) => body as unknown as ListChange);

export const TheList: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async (_url, init) => {
      const change = JSON.parse(String(init?.body)) as ListChange;
      if (change.do === "add") return jsonResponse({ page: { ...projects, lines: [...projects.lines, { id: "new", title: change.title, about: change.about, hidden: false, updatedAt: SAVED, pickedBy: [] }] } });
      return jsonResponse({ page: projects });
    });
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("First choice of 1: Cy Patel")).toBeVisible();
    await expect(canvas.getByText("Second choice of 1: Dee Moss (not in this section now)")).toBeVisible();
    // It has votes, so it can only be hidden.
    await expect(canvas.queryByRole("button", { name: "Delete Platform team" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Delete Interview prep" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Add a choice" }));
    await userEvent.click(canvas.getByRole("button", { name: "Add to the list" }));
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveAccessibleDescription("Give it a title.");
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Garden map");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the list" }));
    await expect(await canvas.findByText("Garden map is on the list.")).toBeVisible();
    await expect(canvas.queryByRole("form", { name: "A new choice" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Move down Platform team" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Show Interview prep" }));
    await waitFor(() => expect(changes()).toEqual([{ do: "add", title: "Garden map", about: "" }, { do: "move", id: "platform", by: 1 }, { do: "hide", id: "prep", hidden: false }]));
  },
};

export const EditingAChoice: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "The list has a choice with that title already.", page: projects }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Edit Platform team" }));
    const form = within(canvas.getByRole("form", { name: "Edit Platform team" }));
    await userEvent.clear(form.getByRole("textbox", { name: "Title" }));
    await userEvent.type(form.getByRole("textbox", { name: "Title" }), "Interview prep");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(await form.findByRole("alert")).toHaveTextContent("The list has a choice with that title already.");
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveValue("Interview prep");
    await userEvent.click(form.getByRole("button", { name: "Cancel" }));
    await expect(changes()).toEqual([{ do: "edit", id: "platform", expected: SAVED, title: "Interview prep", about: "Build a part of this platform." }]);
  },
};

export const ChangingTheDates: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "validation", message: "Votes can't close before pitches do.", page: projects }, 422));
    await userEvent.click(canvas.getByRole("button", { name: "Change the dates" }));
    await expect(canvas.getByLabelText("Pitches close")).toHaveValue("2027-02-01T17:00");
    await userEvent.click(canvas.getByRole("button", { name: "Save the dates" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Votes can't close before pitches do.");
    await expect(changes()).toEqual([{ do: "dates", pitches: "2027-02-01T17:00", votes: "2027-02-03T17:00" }]);
  },
};

export const CopyingAList: StoryObj = {
  render: () => <ProjectsView sections={sections} first={{ ...projects, lines: [], pitches: [], dates: { ...projects.dates, set: false }, copyFrom: [{ id: "tuesday", name: "Tuesday 6:00 PM", count: 4 }] }} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => jsonResponse({ page: projects }));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You haven't set these yet/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Copy a list: Tuesday 6:00 PM" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copy it" }));
    await expect(await canvas.findByText("The list is copied.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(changes()).toEqual([{ do: "copy", from: "tuesday" }]);
  },
};

/** A TA reads the list, and gets no votes and nothing to change. */
export const TheListForATa: StoryObj = {
  render: () => <ProjectsView sections={sections.slice(0, 1)} first={{ ...projects, mayChange: false, picksHref: null, lines: projects.lines.map((line) => ({ ...line, pickedBy: null })) }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("link", { name: "What everyone picked" })).toBeNull();
    await expect(canvas.queryByText(/Cy Patel/)).toBeNull();
  },
};

// --- What everyone picked ------------------------------------------------------------

const lunchPick = { key: "pitch:lunch", title: lunch.title, by: lunch.by, off: null } as const;
const platformPick = { key: "choice:platform", title: "Platform team", by: null, off: null } as const;
const gonePick = { key: "pitch:gone", title: "A pitch that was withdrawn", by: "Dee Moss", off: "withdrawn" } as const;
const someone = (name: string, more: Partial<PersonsPicks> = {}): PersonsPicks => ({ userId: name.split(" ")[0]!.toLowerCase(), name, picks: [null, null], pitched: false, vote: null, teams: [], ...more });
const picks: PicksPage = {
  section: projects.section,
  item: { title: "Pitch or vote for a project" },
  votesUntil: VOTES,
  votesOpen: false,
  people: [
    someone("Cy Patel", { picks: [lunchPick, gonePick], vote: { reason: "I see this at my job.", teammates: "Someone who likes design", work: ["BACK_END", "AI"], credit: "YES" } }),
    someone("Ana Lima", { picks: [lunchPick, null], pitched: true, teams: ["Night Owls"] }),
    someone("Eli Stone"),
  ],
  totals: [{ ...lunchPick, first: 2, second: 0 }, { ...gonePick, first: 0, second: 1 }, { ...platformPick, first: 0, second: 0 }],
  teams: [{ id: "owls", name: "Night Owls", members: 1 }, { id: "trains", name: "Late Trains", members: 0 }],
  teamsHref: "/teaching/teams",
  listHref: "/teaching/projects?section=friday",
};

export const WhatEveryonePicked: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Not on the list now: withdrawn")[0]).toBeVisible();
    await expect(canvas.getByText("One fellow has no pitch and no vote yet.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Pick a team first.");
    await pick(canvas, "Put on a team Cy Patel", "Late Trains (0 on it)");
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    await expect(await canvas.findByText("Cy Patel is on Late Trains, and can see it now.")).toBeVisible();
    await expect(calls()).toEqual([{ url: "/api/admin/teams/members", body: { teamId: "trains", userId: "cy", member: true } }]);
  },
};

export const NotPutOnATeam: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "Only a fellow of this cohort who's in the team's track that semester can be on it.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message }, 409));
    await pick(canvas, "Put on a team Eli Stone", "Night Owls (1 on it)");
    await userEvent.click(canvas.getByRole("button", { name: "Add Eli Stone" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(message);
  },
};
