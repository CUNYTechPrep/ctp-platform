import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fireEvent, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { WorkPage, type PlanPageProps } from "../../app/me/sprint/planning/planning-steps";
import { EMPTY, suggest, takeStep, viewOf, type Board, type BoardIssue, type Facts, type NewSuggestion, type Step } from "../../lib/brainstorm/board";
import { BRAINSTORM_HELP_NOTE, CARD_HELP_NOTE } from "../../lib/homework/help-note";
import type { Row } from "../../lib/brainstorm/outgoing";
import type { BoardAnswer, BoardPage } from "../../lib/brainstorm/shapes";
import type { DashboardPages } from "../../lib/dashboard/pages";
import { teamOf } from "../own-plan-view";
import { planning } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const day = (date: string) => new Date(`2027-${date}T20:00:00.000Z`);
const owls = { id: "owls", name: "Night Owls" };
const issue = (number: number, title: string, more: Partial<BoardIssue> = {}): BoardIssue => ({ key: `map#${number}`, number, title, url: `https://github.com/example/map/issues/${number}`, open: true, own: true, team: owls, size: "medium", week: 5, due: day("03-05"), assigneeIds: ["1"], blockedBy: [], ...more });
const facts: Facts = {
  team: owls,
  weeks: [{ week: 5, due: day("03-05") }, { week: 6, due: day("03-12") }],
  sprintOf: (week) => Math.max(1, Math.floor((week - 1) / 2)),
  members: [{ id: "ana", name: "Ana Lima", gitHubIds: ["1"] }, { id: "ben", name: "Ben Cole", gitHubIds: ["2"] }, { id: "maya", name: "Maya Okafor", gitHubIds: ["3"] }],
  issues: [
    issue(8, "Place details"),
    issue(3, "Quiet hours filter", { week: 4, due: day("02-26"), assigneeIds: ["2"] }),
    issue(12, "Search the spots by campus", { week: 6, due: day("03-12"), size: "large", assigneeIds: ["2", "3"] }),
    issue(2, "Send readings to the map", { key: "meter#2", own: false, team: { id: "larks", name: "Day Larks" }, week: 6, due: day("03-12"), assigneeIds: [] }),
    issue(4, "Search by name", { open: false }),
  ],
  now: day("03-02"),
  canLive: true,
};
const steps = (...all: Step[]): Board => all.reduce((board, step) => { const next = takeStep(board, step, facts); if (!next.ok) throw new Error(next.message); return next.board; }, EMPTY);
const planned = steps({ is: "add", title: "Photos of a room", done: "Someone adds a photo and sees it on the place's page." }, { is: "add", title: "Colors for color-blind people", done: "" }, { is: "move", card: "d1", place: { member: "maya", week: 5 } }, { is: "link", card: "d1", by: "map#8", on: true }, { is: "move", card: "map#8", place: { member: "maya", week: 5 } });
const ideas: NewSuggestion[] = [
  { kind: "question", card: "d1", text: "Who may take a photo down again?" },
  { kind: "card", title: "Report a wrong place", done: "Someone reports a place, and the team sees it.", size: "small", week: 5, blockedBy: [] },
  { kind: "change", card: "map#12", field: "text", value: "It finds campuses by their short names too." },
  { kind: "link", card: "map#12", by: "meter#2" },
  { kind: "question", card: null, text: "Is this for new students or for everyone?" },
];

let board = EMPTY;
let version = 0;
let left: number | null = 12;
const pageOf = (now: Board, more: Partial<BoardPage> = {}, about = facts): BoardPage => ({
  ...viewOf(now, about),
  teamId: "owls", name: "Night Owls", northStar: "Students without a quiet home find a place to study within ten minutes.", sprint: 2, sprints: [2, 3],
  weeks: facts.weeks.map(({ week, due }) => ({ week, due: due.toISOString() })),
  members: facts.members.map(({ id, name }) => ({ id, name, you: id === "maya" })),
  repoUrl: "https://github.com/example/map", hasIssues: true, canLive: about.canLive === true, labels: [],
  others: [{ key: "meter#2", title: "Send readings to the map", url: "https://github.com/example/meter/issues/2", team: "Day Larks", here: false }],
  shares: ["Day Larks"], left, unread: false, publishing: null, stamp: String(version), ...more,
});
/** The platform: it takes each step the way the server does. */
const platform = createFetchStub(() => jsonResponse({ is: "same" }));
/** What the AI says about the words that someone put on a card. */
let aboutCard: BoardAnswer = { is: "same" };
const calls = (method: string) => (platform.spy.mock.calls as unknown as [string, RequestInit][]).filter(([, init]) => init.method === method).map(([, { body }]) => JSON.parse(String(body)));
const reply = (answer: BoardAnswer) => jsonResponse(answer);
const works = (ask: () => Response = () => reply({ is: "no answer" })) =>
  platform.spy.mockImplementation((async (_path: string, { method, body }: RequestInit) => {
    if (method === "POST") return (JSON.parse(String(body)) as { wrote?: string }).wrote ? reply(aboutCard) : ask();
    if (method === "GET") return reply({ is: "same" });
    const next = takeStep(board, (JSON.parse(String(body)) as { step: Step }).step, facts);
    if (!next.ok) return jsonResponse({ message: next.message }, 409);
    ({ board } = next);
    version += 1;
    return reply({ is: "board", page: pageOf(board) });
  }) as never);

/** Planning, of a team that has the board. */
const BoardOf = ({ board: page, canPublish = false, ...rest }: PlanPageProps & { board: BoardPage; canPublish?: boolean }) => <WorkPage {...rest} work={{ is: "board", page, canPublish }} />;

const meta = {
  title: "Pages/Planning board",
  component: BoardOf,
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
  args: { frame: { pages, current: "/me/sprint" }, teams: [{ id: "owls", name: "Night Owls" }], team: teamOf(planning), /** Its Backlog is the one on the board. */ sprint: { ...planning, work: planning.work && { ...planning.work, backlog: [] } }, board: pageOf(planned) },
  beforeEach: () => {
    [board, version, left] = [planned, 0, 12];
    aboutCard = { is: "same" };
    const remove = platform.install();
    works();
    return remove;
  },
} satisfies Meta<typeof BoardOf>;
export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;
const lane = (canvas: Canvas, name: string) => within(canvas.getByRole("group", { name }));
const cardsIn = (canvas: Canvas, list: string) => within(canvas.getByRole("list", { name: list })).getAllByRole("listitem").map((row) => row.querySelector("p")!.textContent);

/** A sprint while the team plans it: cards for each teammate and week, one left from before, and two that get in each other's way. */
export const Planning: Story = {
  args: { shares: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Under All teams, the teams that share your repo see which issues you have\./)).toBeVisible();
    const tabs = within(canvas.getByRole("navigation", { name: "Pages of the sprint" }));
    await expect(tabs.getAllByRole("link").map((link) => link.textContent)).toEqual(["This sprint", "Planning", "Standup", "Every team"]);
    await expect(tabs.getByRole("link", { name: "Planning" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvas.getByRole("navigation", { name: "Pages of Planning" })).getByRole("link", { name: "Goal and work" })).toHaveAttribute("aria-current", "page");
    // Publish is far down on a phone.
    await expect(canvas.getByText(/^3 cards have something that isn't on GitHub yet\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Go to Publish" })).toHaveAttribute("href", "#to-github");
    await expect(lane(canvas, "Maya Okafor (you)").getByText("4 points, and on 1 card with someone")).toBeVisible();
    await expect(lane(canvas, "Ana Lima").getByText("Free")).toBeVisible();
    // A large one spans both weeks.
    await expect(cardsIn(canvas, "Ben Cole, the whole sprint")).toEqual(["Search the spots by campus, in a new tab"]);
    await expect(cardsIn(canvas, "Cards without a place")[0]).toContain("Quiet hours filter");
    await expect(canvas.getByText("Carried over from Sprint 1")).toBeVisible();
    await expect(within(canvas.getByRole("group", { name: "Cards in each other's way" })).getByRole("listitem")).toHaveTextContent("You can't start Photos of a room until you finish Place details, and both are due Mar 5.");
    await expect(within(canvas.getByRole("list", { name: "Changes to Place details" })).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["For Maya Okafor"]);
    const form = new URL(canvas.getByRole("link", { name: /^Open on GitHub Photos of a room/ }).getAttribute("href")!);
    await expect([form.searchParams.get("title"), form.searchParams.get("milestone"), form.searchParams.get("labels")]).toEqual(["Photos of a room", "Week 5", "type: feature"]);
  },
};
export const EmptyBoard: Story = { args: { board: pageOf(EMPTY, { cards: [], warnings: [], points: {}, done: 0, northStar: "", hasIssues: false, repoUrl: null, others: [], shares: [], sprints: [2] }) } };
/** What someone types while the last one is on its way stays. */
export const KeepsTheNextIdea: Story = {
  play: async ({ canvas }) => {
    let answer: () => void = () => {};
    const save = platform.spy.getMockImplementation()! as unknown as (path: string, init: RequestInit) => Promise<Response>;
    platform.spy.mockImplementation((async (path: string, init: RequestInit) => { if (init.method === "PUT") await new Promise<void>((resolve) => { answer = resolve; }); return save(path, init); }) as never);
    const idea = canvas.getByRole("textbox", { name: "Your next idea" });
    await userEvent.type(idea, "Offline map");
    await userEvent.click(canvas.getByRole("button", { name: "Add as a card" }));
    await waitFor(() => expect(calls("PUT")).toHaveLength(1));
    await userEvent.type(idea, " and tiles");
    answer();
    await waitFor(() => expect(cardsIn(canvas, "Cards without a place")).toContain("Offline map"));
    await expect(idea).toHaveValue("Offline map and tiles");
  },
};
/** They went on to the next step before it was saved. That page was made without it, so it's asked for again. */
export const LeavesBeforeItsSaved: Story = {
  tags: ["!design-system"],
  render: function Goes(args) {
    const [left, setLeft] = useState(false);
    return left ? <p>Start</p> : <><button type="button" onClick={() => setLeft(true)}>Next page</button><BoardOf {...args} /></>;
  },
  play: async ({ canvas }) => {
    routerMock.refresh.mockClear();
    let answer: () => void = () => {};
    const save = platform.spy.getMockImplementation()! as unknown as (path: string, init: RequestInit) => Promise<Response>;
    platform.spy.mockImplementation((async (path: string, init: RequestInit) => { if (init.method === "PUT") await new Promise<void>((resolve) => { answer = resolve; }); return save(path, init); }) as never);
    await userEvent.click(canvas.getByRole("button", { name: "Move Colors for color-blind people" }));
    await userEvent.click(canvas.getByRole("button", { name: "Put it here Ana Lima, Week 6" }));
    await waitFor(() => expect(calls("PUT")).toHaveLength(1));
    await userEvent.click(canvas.getByRole("button", { name: "Next page" }));
    await expect(canvas.getByText("Start")).toBeVisible();
    await expect(routerMock.refresh).not.toHaveBeenCalled();
    answer();
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalledTimes(1));
  },
};
/** The board does everything without the AI too. */
export const WithoutTheAi: Story = {
  args: { board: pageOf(planned, { left: null }) },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Ask the AI" })).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", { name: "Your next idea" }), "Offline map{enter}It works in the subway");
    await userEvent.click(canvas.getByRole("button", { name: "Add as a card" }));
    await waitFor(() => expect(cardsIn(canvas, "Cards without a place")).toContain("Offline map"));
    await expect(calls("PUT")).toEqual([{ teamId: "owls", sprint: 2, step: { is: "add", title: "Offline map", done: "It works in the subway" } }]);
    await expect(canvas.getByRole("textbox", { name: "Your next idea" })).toHaveValue("");
  },
};

/** Pick a card up with its button, and put it down with another. */
export const Moves: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Move Colors for color-blind people" }));
    await expect(canvas.getByText("Where does “Colors for color-blind people” go?")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Put it here Ana Lima, Week 6" }));
    await waitFor(() => expect(cardsIn(canvas, "Ana Lima, Week 6")).toEqual(["Colors for color-blind people"]));
    await expect(lane(canvas, "Ana Lima").getByText("2 points")).toBeVisible();
    // The page says where it is now, and the keyboard goes on from the same card.
    await expect(canvas.getByText("“Colors for color-blind people” is now under Ana Lima, Week 6.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move Colors for color-blind people" })).toHaveFocus());
    await expect(canvas.queryByRole("button", { name: /^Put it here/ })).toBeNull();
    // Dragging does the same.
    const card = canvas.getByRole("button", { name: "Move Colors for color-blind people" }).closest("li")!;
    const dataTransfer = new DataTransfer();
    await fireEvent.dragStart(card, { dataTransfer });
    // The page stays still under the mouse, so there are no buttons now.
    await expect(canvas.queryByRole("button", { name: /^Put it here/ })).toBeNull();
    const spot = lane(canvas, "Nobody yet").getByText(/^Week 5/).parentElement!;
    await fireEvent.dragOver(spot, { dataTransfer });
    await fireEvent.drop(spot, { dataTransfer });
    await waitFor(() => expect(cardsIn(canvas, "Nobody yet, Week 5")).toEqual(["Colors for color-blind people"]));
  },
};

const someday = { ...facts, issues: [...facts.issues, ...["Offline map", "Open a place in Maps", "Say how loud it is", "Show the way there", "Save a place for later", "Places with outlets", "Spanish", "Opening hours in summer"].map((title, index) => issue(30 + index, title, { week: null, due: null, assigneeIds: [], size: null }))] };
/** What's for later: open issues without a week, and new cards. All of them show. */
export const Backlog: Story = {
  args: { board: pageOf(planned, {}, someday) },
  beforeEach: () => {
    platform.spy.mockImplementation((async (_path: string, { method, body }: RequestInit) => {
      if (method === "GET") return reply({ is: "same" });
      const next = takeStep(board, (JSON.parse(String(body)) as { step: Step }).step, someday);
      if (!next.ok) return jsonResponse({ message: next.message }, 409);
      ({ board } = next);
      version += 1;
      return reply({ is: "board", page: pageOf(board, {}, someday) });
    }) as never);
  },
  play: async ({ canvas }) => {
    await expect(cardsIn(canvas, "Backlog")).toHaveLength(8);
    // However long it is, what comes next is before it.
    const after = (one: HTMLElement, other: HTMLElement) => (one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const backlog = canvas.getByRole("heading", { level: 2, name: "Backlog" });
    await expect([after(canvas.getByRole("heading", { name: "Publish" }), backlog), after(canvas.getByRole("link", { name: "Go on to Roles" }), backlog)]).toEqual([true, true]);
    // The places are far up from a card at the end, so the keyboard goes there and comes back.
    await userEvent.click(canvas.getByRole("button", { name: "Move Spanish #36" }));
    await waitFor(() => expect(canvas.getByText("Where does “Spanish” go?")).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Leave it where it is" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move Spanish #36" })).toHaveFocus());
    await expect(canvas.getByRole("link", { name: /^New issue/ })).toBeVisible();
    // Into the Backlog: no week and nobody on it, so no points.
    await userEvent.click(canvas.getByRole("button", { name: "Move Place details #8" }));
    // It's on GitHub, so it can't go back to the ones that nobody sorted.
    await expect(canvas.queryByRole("button", { name: "Put it here No place yet" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Put it here Backlog" }));
    await waitFor(() => expect(within(canvas.getByRole("list", { name: "Changes to Place details" })).getByRole("listitem")).toHaveTextContent("Into the Backlog, without a week or a person"));
    await expect(lane(canvas, "Maya Okafor (you)").getByText("2 points, and on 1 card with someone")).toBeVisible();
    await expect(cardsIn(canvas, "Backlog")).toHaveLength(9);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move Place details #8" })).toHaveFocus());
    // Out of it: the place says who and which week.
    await userEvent.click(canvas.getByRole("button", { name: "Move Offline map #30" }));
    await userEvent.click(canvas.getByRole("button", { name: "Put it here Ana Lima, Week 6" }));
    await waitFor(() => expect(cardsIn(canvas, "Ana Lima, Week 6")).toEqual(["Offline map, in a new tab"]));
    await expect(calls("PUT").map(({ step }) => step.place)).toEqual(["backlog", { member: "ana", week: 6 }]);
  },
};

/** What the AI suggests. Nothing changes before someone accepts it. */
export const Suggests: Story = {
  args: { board: pageOf(suggest(planned, ideas, facts).board) },
  beforeEach: () => {
    ({ board } = suggest(planned, ideas, facts));
    works(() => { board = { ...board, suggestions: board.suggestions.filter(({ kind, ...one }) => !(kind === "question" && "card" in one && one.card === null)) }; version += 1; return reply({ is: "board", page: pageOf(board), added: 0 }); });
  },
  play: async ({ canvas }) => {
    const list = within(canvas.getByRole("region", { name: "What the AI suggests" }));
    await expect(list.getAllByRole("listitem")).toHaveLength(5);
    await userEvent.click(list.getByRole("button", { name: "Accept Report a wrong place" }));
    await waitFor(() => expect(cardsIn(canvas, "Nobody yet, Week 5")).toEqual(["Report a wrong place"]));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "What the AI suggests" })).toHaveFocus());
    await userEvent.type(list.getByRole("textbox", { name: "Who may take a photo down again?" }), "Whoever added it");
    await userEvent.click(list.getByRole("button", { name: "Answer Who may take a photo down again?" }));
    await waitFor(() => expect(list.queryByRole("textbox", { name: "Who may take a photo down again?" })).toBeNull());
    await userEvent.click(list.getByRole("button", { name: /^Skip “Search the spots by campus” waits for/ }));
    await waitFor(() => expect(list.getAllByRole("listitem")).toHaveLength(2));
    // The answer is on the card.
    await userEvent.click(canvas.getByRole("button", { name: "Change Photos of a room" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(dialog.getByRole("textbox", { name: "Done when" })).toHaveValue("Someone adds a photo and sees it on the place's page.\nWho may take a photo down again? Whoever added it");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    // One about the idea goes back to the AI.
    await userEvent.type(list.getByRole("textbox", { name: "Is this for new students or for everyone?" }), "New ones");
    await userEvent.click(list.getByRole("button", { name: /^Answer Is this/ }));
    await waitFor(() => expect(calls("POST").filter(({ wrote }) => !wrote)).toEqual([{ teamId: "owls", sprint: 2, idea: "New ones", answers: expect.any(Number) }]));
    await waitFor(() => expect(list.getAllByRole("listitem")).toHaveLength(1));
  },
};

/** A teammate answers the same question first. What's typed stays until it's put away. */
export const AnsweredMeanwhile: Story = {
  args: { board: pageOf(suggest(planned, ideas.slice(0, 1), facts).board) },
  play: async ({ canvas }) => {
    const every = spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const answer = canvas.getByRole("textbox", { name: "Who may take a photo down again?" });
    await userEvent.type(answer, "Whoever added it");
    version += 1;
    platform.spy.mockImplementation((async () => reply({ is: "board", page: pageOf(planned) })) as never);
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(canvas.getByText(/^A teammate answered or skipped this one/)).toBeVisible());
    await expect(answer).toHaveValue("Whoever added it");
    await userEvent.click(canvas.getByRole("button", { name: /^Put it away/ }));
    await waitFor(() => expect(canvas.queryByRole("region", { name: "What the AI suggests" })).toBeNull());
    every.mockRestore();
  },
};

/** An idea goes to the AI, and stays in the box when no answer comes. */
export const AsksTheAi: Story = {
  play: async ({ canvas }) => {
    const box = canvas.getByRole("textbox", { name: "Your next idea" });
    await userEvent.type(box, "People find wrong places");
    await userEvent.click(canvas.getByRole("button", { name: "Ask the AI" }));
    await waitFor(() => expect(canvas.getByText(/The AI didn't answer\. Your idea is still in the box/)).toBeVisible());
    await expect(box).toHaveValue("People find wrong places");
    works(() => { const next = suggest(board, ideas.slice(1, 2), facts); ({ board } = next); version += 1; left = 11; return reply({ is: "board", page: pageOf(board), added: next.added }); });
    await userEvent.click(canvas.getByRole("button", { name: "Ask the AI" }));
    await waitFor(() => expect(canvas.getByText("There's 1 new suggestion below.")).toBeVisible());
    await expect(box).toHaveValue("");
    await expect(canvas.getByText("11 answers left today, for the whole team")).toBeVisible();
  },
};
/** Only the person who wrote it sees where to get help. */
export const ShowsWhereToGetHelp: Story = {
  beforeEach: () => { works(() => reply({ is: "help", help: "You can call or text 988 at any time." })); },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Your next idea" }), "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Ask the AI" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("You can call or text 988 at any time.");
    await expect(canvas.getByRole("textbox", { name: "Your next idea" })).toHaveValue("");
  },
};

/** For words on a card, the note comes after it's saved. Only what this person wrote is asked about, and the note stays until they close it. */
export const ShowsWhereToGetHelpForACard: Story = {
  beforeEach: () => { aboutCard = { is: "help", help: CARD_HELP_NOTE }; },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Your next idea" }), "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Add as a card" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/What you wrote is on your team's board/);
    await expect(canvas.getByRole("button", { name: "Change Something" })).toBeVisible();
    await expect(calls("POST")).toEqual([{ teamId: "owls", sprint: 2, idea: "", wrote: "Something" }]);
    await waitFor(() => expect(canvas.getByRole("group", { name: "Where to get help" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Close this note" }));
    await expect(canvas.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(canvas.getByRole("textbox", { name: "Your next idea" })).toHaveFocus());
  },
};
const helpNote = (canvas: Canvas) => canvas.findByRole("group", { name: "Where to get help" });
/** Words we know aren't saved. Nothing on the page says that they are, and the keyboard stays with the note. */
export const HelpInPlaceOfAnAnswer: Story = {
  args: { board: pageOf(suggest(planned, ideas, facts).board) },
  beforeEach: () => { platform.spy.mockImplementation((async (_path: string, { method }: RequestInit) => reply(method === "PUT" ? { is: "help", help: BRAINSTORM_HELP_NOTE } : { is: "same" })) as never); },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Who may take a photo down again?" }), "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Answer Who may take a photo down again?" }));
    await expect(await helpNote(canvas)).toHaveTextContent("We didn't save what you wrote");
    await waitFor(() => expect(canvas.getByRole("group", { name: "Where to get help" })).toHaveFocus());
    await expect(canvas.queryByText("It's on the board.")).toBeNull();
    // From a card's form too.
    await userEvent.click(canvas.getByRole("button", { name: "Change Colors for color-blind people" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Done when" }), "Something");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(canvas.getByRole("group", { name: "Where to get help" })).toHaveFocus());
    await expect(canvas.queryByText("It's on the board.")).toBeNull();
  },
};
/** An answer that's on the board by the time the note comes. The note says so, and no other line does. */
export const HelpAfterAnAnswer: Story = {
  args: { board: pageOf(suggest(planned, ideas, facts).board) },
  beforeEach: () => {
    ({ board } = suggest(planned, ideas, facts));
    aboutCard = { is: "help", help: CARD_HELP_NOTE };
  },
  play: async ({ canvas }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Who may take a photo down again?" }), "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Answer Who may take a photo down again?" }));
    await expect(await helpNote(canvas)).toHaveTextContent("What you wrote is on your team's board");
    await waitFor(() => expect(canvas.getByRole("group", { name: "Where to get help" })).toHaveFocus());
    await expect(canvas.queryByText("It's on the board.")).toBeNull();
    await expect(calls("POST")).toEqual([{ teamId: "owls", sprint: 2, idea: "", wrote: "Something" }]);
  },
};
/** The note comes while the AI still reads the next idea. Its answer is there afterwards, and no line about it next to the note. */
export const HelpWhileTheAiReads: Story = {
  play: async ({ canvas }) => {
    const waiting: Record<"wrote" | "idea", (one: Response) => void> = { wrote: () => {}, idea: () => {} };
    const save = platform.spy.getMockImplementation()! as unknown as (path: string, init: RequestInit) => Promise<Response>;
    platform.spy.mockImplementation((async (path: string, init: RequestInit) => (init.method === "POST" ? new Promise<Response>((resolve) => { waiting[(JSON.parse(String(init.body)) as { wrote?: string }).wrote ? "wrote" : "idea"] = resolve; }) : save(path, init))) as never);
    const idea = canvas.getByRole("textbox", { name: "Your next idea" });
    await userEvent.type(idea, "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Add as a card" }));
    await waitFor(() => expect(idea).toHaveValue(""));
    await userEvent.type(idea, "Search by campus");
    await userEvent.click(canvas.getByRole("button", { name: "Ask the AI" }));
    await waitFor(() => expect(calls("POST")).toHaveLength(2));
    waiting.wrote(reply({ is: "help", help: CARD_HELP_NOTE }));
    await helpNote(canvas);
    waiting.idea(reply({ is: "board", page: pageOf(board), added: 1 }));
    await waitFor(() => expect(idea).toHaveValue(""));
    await expect(canvas.getByRole("group", { name: "Where to get help" })).toBeVisible();
    await expect(canvas.queryByText("There's 1 new suggestion below.")).toBeNull();
  },
};
/** It isn't scrolled away, and nothing covers it. */
function expectInSight(one: HTMLElement) {
  const { left, top, width, height } = one.getBoundingClientRect();
  const seen = document.elementFromPoint(left + width / 2, top + height / 2);
  return expect(seen !== null && one.contains(seen)).toBe(true);
}
/** The note comes while a card's form is open. It's in the form too, where it can be seen, and what someone types there keeps the keyboard. Once the form closes, the one on the page has it. */
export const HelpWhileAFormIsOpen: Story = {
  play: async ({ canvas }) => {
    let answer: (one: Response) => void = () => {};
    const save = platform.spy.getMockImplementation()! as unknown as (path: string, init: RequestInit) => Promise<Response>;
    platform.spy.mockImplementation((async (path: string, init: RequestInit) => (init.method === "POST" ? new Promise<Response>((resolve) => { answer = resolve; }) : save(path, init))) as never);
    await userEvent.type(canvas.getByRole("textbox", { name: "Your next idea" }), "Something");
    await userEvent.click(canvas.getByRole("button", { name: "Add as a card" }));
    await waitFor(() => expect(calls("POST")).toHaveLength(1));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Change Colors for color-blind people" })).toBeEnabled());
    await userEvent.click(canvas.getByRole("button", { name: "Change Colors for color-blind people" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await expect(dialog.queryByRole("group", { name: "Where to get help" })).toBeNull();
    const title = dialog.getByRole("textbox", { name: "Title" });
    await userEvent.click(title);
    // At the end of a long form, so the note has to bring itself into sight.
    const form = within(document.body).getByRole("dialog");
    form.style.maxHeight = "240px";
    form.scrollTop = form.scrollHeight;
    answer(reply({ is: "help", help: CARD_HELP_NOTE }));
    const inForm = await dialog.findByRole("group", { name: "Where to get help" });
    await expect(within(inForm).getByRole("alert")).toHaveTextContent("What you wrote is on your team's board");
    await waitFor(() => expectInSight(inForm));
    await expect(title).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(canvas.getByRole("group", { name: "Where to get help" })).toHaveFocus());
  },
};

/** Changing a card: its words, its size, what it waits for. */
export const ChangesACard: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Change Colors for color-blind people" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("textbox", { name: "Title" })).toBeVisible());
    await userEvent.type(dialog.getByRole("textbox", { name: "Done when" }), "Four people check it");
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Size" }), "small");
    await userEvent.click(dialog.getByRole("combobox", { name: "Waits for" }));
    await userEvent.type(dialog.getByRole("combobox", { name: "Waits for" }), "readings");
    await userEvent.click(await within(document.body).findByRole("option", { name: "Send readings to the map (Day Larks)" }));
    await waitFor(() => expect(within(dialog.getByRole("list", { name: "Waits for" })).getByText("Send readings to the map (Day Larks)")).toBeVisible());
    // The link was saved at once, and what's typed is still there.
    await expect(dialog.getByRole("textbox", { name: "Done when" })).toHaveValue("Four people check it");
    await expect(dialog.queryByText(/Someone changed this card/)).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(calls("PUT").at(-1).step).toMatchObject({ is: "edit", card: "d2", text: "Four people check it", size: "small" });
  },
};
/** A teammate changes the same card meanwhile. What's typed stays, and they pick. */
export const ChangedMeanwhile: Story = {
  play: async ({ canvas }) => {
    const every = spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await userEvent.click(canvas.getByRole("button", { name: "Change Photos of a room" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    const title = dialog.getByRole("textbox", { name: "Title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Pictures");
    const theirs = takeStep(board, { is: "edit", card: "d1", rev: board.drafts[0]!.rev, title: "Photos of every room", text: "", size: null }, facts);
    if (theirs.ok) ({ board } = theirs);
    version += 1;
    platform.spy.mockImplementation((async () => reply({ is: "board", page: pageOf(board) })) as never);
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(dialog.getByText("Photos of every room")).toBeVisible());
    await expect(title).toHaveValue("Pictures");
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Keep mine" }));
    await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
    every.mockRestore();
  },
};
export const SignedOutMeanwhile: Story = {
  play: async ({ canvas }) => {
    platform.spy.mockImplementation((async () => jsonResponse({ message: "You're signed out. Sign in again in another tab, and what you typed here stays." }, 401)) as never);
    document.dispatchEvent(new Event("visibilitychange"));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("This page isn't up to date. You're signed out.");
  },
};

const row = (more: Partial<Row> & Pick<Row, "is" | "title">): Row => ({ url: null, does: [], text: null, before: null, result: { is: "waiting" }, ...more });
const outgoing: Row[] = [
  row({ is: "milestone", title: "The milestone “Week 6”", does: ["Makes it in the repo"] }),
  row({ is: "new", title: "Photos of a room", does: ["Milestone: Week 5", "Assigned to Maya Okafor", "Labels: type: feature"], text: "## Done when\n\nSomeone adds a photo and sees it on the place's page.\n\nFrom the team's board on CTP's platform (3f9a1c20b7e4d586)" }),
  row({ is: "change", title: "Place details", url: "https://github.com/example/map/issues/8", does: ["Assigned to Maya Okafor", "Adds words at the end"], before: "Someone opens a place and sees when it's open.", text: "## Added in the planning for Sprint 2\n\nIt says how loud it is." }),
  row({ is: "link", title: "Photos of a room", does: ["Blocked by “Place details”"] }),
];
const list = { is: "list", id: "list-1", repo: "example/map", rows: outgoing, left: [{ title: "Colors for color-blind people", why: "It has no place yet. Give it a week, or put it in the Backlog." }], people: ["Maya Okafor"] };
const publishes = (answer: () => Response, listed: () => Response = () => jsonResponse(list), after: () => BoardPage = () => pageOf(EMPTY, { cards: [] })) =>
  platform.spy.mockImplementation((async (path: string, { method }: RequestInit) => (path.endsWith("/publish") ? (method === "POST" ? listed() : answer()) : reply(path.includes("stamp=&") || path.endsWith("stamp=") ? { is: "board", page: after() } : { is: "same" }))) as never);

/** The list is there by itself once someone gets to it. */
const toPublish = (canvas: Canvas) => {
  const box = canvas.getByRole("group", { name: "Publish the board" });
  box.scrollIntoView({ block: "center" });
  return within(box);
};

/** The whole board goes to GitHub with one press, after everyone read what goes out. */
export const Publishes: Story = {
  args: { canPublish: true },
  beforeEach: () => { publishes(() => jsonResponse({ is: "published", rows: outgoing.map((one, index): Row => ({ ...one, text: null, before: null, result: index === 2 ? { is: "skipped", note: "Someone changed it on GitHub after you looked: its title is “Places” now." } : index === 3 ? { is: "unknown", note: "GitHub didn't say whether it did this. Look there before you try again." } : { is: "done" } })) })); },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    const rows = within(await box.findByRole("list", { name: "What goes to GitHub" }));
    await expect(rows.getAllByRole("listitem")).toHaveLength(4);
    await expect(box.getByText("This goes to example/map")).toBeVisible();
    // Nobody pressed anything for it.
    await expect(calls("POST")).toEqual([{ teamId: "owls", sprint: 2, byItself: true }]);
    await expect(canvas.getByRole("list", { name: "Look at these first" })).toHaveTextContent("Colors for color-blind people");
    await expect(box.getByText("Anyone can read this")).toBeVisible();
    await expect(box.getByText(/GitHub shows who's assigned: Maya Okafor\./)).toBeVisible();
    await expect(within(box.getByRole("list", { name: "This stays on the board" })).getByRole("listitem")).toHaveTextContent("Colors for color-blind people: It has no place yet.");
    await userEvent.click(rows.getByText("What it says on GitHub now"));
    await expect(rows.getByText("Someone opens a place and sees when it's open.")).toBeVisible();
    await expect(calls("PUT")).toEqual([]);
    await userEvent.click(box.getByRole("button", { name: "Publish 4 changes" }));
    // What became of it stays, also when the board has nothing left.
    await waitFor(() => expect(canvas.getByText("GitHub has everything on the board.")).toBeVisible());
    await waitFor(() => expect(canvas.getByText("2 of 4 changes done")).toHaveFocus());
    await expect(within(canvas.getByRole("list", { name: "What became of each change" })).getAllByRole("listitem").map((one) => one.lastElementChild!.textContent)).toEqual(["Done", expect.stringContaining("Done"), expect.stringMatching(/^Not done\. Someone changed it/), expect.stringMatching(/^Not sure\./)]);
    // The press says which list, and nothing else.
    await expect(calls("PUT")).toEqual([{ list: "list-1" }]);
  },
};
export const CannotPublish: Story = {
  args: { canPublish: true },
  beforeEach: () => { publishes(() => jsonResponse({ message: "The board changed since you looked at the list, so nothing was sent. Look at it again." }, 409), undefined, () => pageOf(planned, { stamp: "newer" })); },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    await userEvent.click(await box.findByRole("button", { name: "Publish 4 changes" }));
    await expect(await box.findByRole("alert")).toHaveTextContent("The board changed since you looked at the list, so nothing was sent.");
    // The page looks again, and what went wrong stays there to read.
    await waitFor(() => expect(box.getByText("This goes to example/map")).toHaveFocus());
    await expect(box.getByRole("button", { name: "Publish 4 changes" })).toBeVisible();
    await expect(box.getByRole("alert")).toBeVisible();
  },
};
/** What the board says it is when a page looks. */
let stamp = "newer";
/** A teammate changes the board while someone reads. The new list says so, marks what's new, and waits a moment before it can be published. */
export const ListChanged: Story = {
  args: { canPublish: true },
  beforeEach: () => {
    const changed = { ...list, id: "list-2", rows: [...outgoing.slice(0, 1), { ...outgoing[1]!, text: outgoing[1]!.text!.replace("3f9a1c20b7e4d586", "0c44d1e29a7b6f35") }, outgoing[2]!, row({ is: "change", title: "Old work", url: "https://github.com/example/map/issues/1", does: ["Closes it"] })] };
    platform.spy.mockImplementation((async (path: string, { method }: RequestInit) =>
      path.endsWith("/publish") ? jsonResponse(method === "PUT" ? { is: "published", rows: [] } : calls("POST").length === 1 ? list : changed) : reply({ is: "board", page: pageOf(planned, { stamp: "newer" }) })) as never);
  },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    const button = await box.findByRole("button", { name: "Publish 4 changes" });
    await expect(button).not.toHaveAttribute("aria-disabled");
    document.dispatchEvent(new Event("visibilitychange"));
    // Nobody can press the old one, and it says why next to the button.
    await expect(await box.findByText("Something changed, so this list gets new first. Wait a moment.")).toBeVisible();
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await new Promise((done) => setTimeout(done, 3_500));
    await expect(box.getByRole("status")).toHaveTextContent("The list changed. Read it again.");
    await expect(box.getByText(/^The list changed at .+, and what's new is marked\. Read it again before you publish it\.$/)).toBeVisible();
    // A new issue has another mark with each list, and that's no change.
    const rows = within(box.getByRole("list", { name: "What goes to GitHub" })).getAllByRole("listitem");
    await expect(rows.map((one) => within(one).queryByText("New in this list") !== null)).toEqual([false, false, false, true]);
    button.click();
    await expect(calls("PUT")).toEqual([]);
    await new Promise((done) => setTimeout(done, 4_500));
    await expect(button).not.toHaveAttribute("aria-disabled");
    await userEvent.click(button);
    await waitFor(() => expect(calls("PUT")).toEqual([{ list: "list-2" }]));
  },
};
/** The board changes twice before someone publishes. What was new the first time is still marked, also once they could have read it. */
export const ListChangedTwice: Story = {
  tags: ["!design-system"],
  args: { canPublish: true },
  beforeEach: () => {
    const more = (number: number, title: string) => row({ is: "change", title, url: `https://github.com/example/map/issues/${number}`, does: ["Closes it"] });
    const lists = [list, { ...list, id: "list-2", rows: [...outgoing, more(1, "Old work")] }, { ...list, id: "list-3", rows: [...outgoing, more(1, "Old work"), more(2, "Older work")] }];
    stamp = "newer";
    platform.spy.mockImplementation((async (path: string) => (path.endsWith("/publish") ? jsonResponse(lists[Math.min(calls("POST").length, 3) - 1]) : reply({ is: "board", page: pageOf(planned, { stamp }) }))) as never);
  },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    const marked = () => within(box.getByRole("list", { name: "What goes to GitHub" })).getAllByRole("listitem").filter((one) => within(one).queryByText("New in this list")).length;
    await box.findByRole("button", { name: "Publish 4 changes" });
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 3_500));
    await expect(marked()).toBe(1);
    await new Promise((done) => setTimeout(done, 4_500));
    await expect(box.getByRole("button", { name: "Publish 5 changes" })).not.toHaveAttribute("aria-disabled");
    stamp = "newest";
    document.dispatchEvent(new Event("visibilitychange"));
    await new Promise((done) => setTimeout(done, 3_500));
    await expect(box.getByRole("button", { name: "Publish 6 changes" })).toBeVisible();
    await expect(marked()).toBe(2);
  },
};
/** The part stays when nothing waits, so nobody has to wonder where it went. */
export const NothingToPublish: Story = {
  args: { canPublish: true, board: pageOf(planned, { cards: [] }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Publish" })).toBeVisible();
    await expect(canvas.getByText("GitHub has everything on the board.")).toBeVisible();
    await expect(calls("POST")).toEqual([]);
  },
};
/** Nobody can say what became of it, so the page doesn't say that it didn't work. */
export const LostWhilePublishing: Story = {
  args: { canPublish: true },
  beforeEach: () => { publishes(() => { throw new TypeError("no network"); }); },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    await userEvent.click(await box.findByRole("button", { name: "Publish 4 changes" }));
    await expect(await box.findByRole("alert")).toHaveTextContent("We lost the connection, so we can't say what was published.");
  },
};
/** It doesn't work by itself, like when the team looked too often today. A press still does. */
export const LooksAgain: Story = {
  args: { canPublish: true },
  beforeEach: () => { publishes(() => jsonResponse({ is: "published", rows: [] }), () => (calls("POST").at(-1)?.byItself ? jsonResponse({ message: "Your team looked at this a lot today, so the page doesn't do it by itself anymore. Press Look again." }, 409) : jsonResponse(list))); },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    await expect(await box.findByRole("alert")).toHaveTextContent("Your team looked at this a lot today");
    await userEvent.click(box.getByRole("button", { name: "Look again" }));
    await waitFor(() => expect(box.getByText("This goes to example/map")).toHaveFocus());
    await expect(box.queryByRole("alert")).toBeNull();
    await expect(calls("POST").at(-1)).toEqual({ teamId: "owls", sprint: 2 });
  },
};
/** A label wasn't in the repo, so nothing could go out. Once someone made it there, they can look again without changing the board. */
export const NothingInTheList: Story = {
  args: { canPublish: true },
  beforeEach: () => { publishes(() => jsonResponse({ is: "published", rows: [] }), () => jsonResponse(calls("POST").at(-1)?.byItself ? { ...list, id: "", rows: [], people: [], left: [{ title: "Photos of a room", why: "One of its labels isn't in the repo." }] } : list)); },
  play: async ({ canvas }) => {
    const box = toPublish(canvas);
    await expect(await box.findByText("There's nothing to publish yet.")).toBeVisible();
    await userEvent.click(box.getByRole("button", { name: "Look again" }));
    await waitFor(() => expect(box.getByText("This goes to example/map")).toHaveFocus());
    await expect(calls("POST").map(({ byItself }) => byItself)).toEqual([true, undefined]);
  },
};
/** They were in another tab when the page wanted to look. */
export const LooksOnceTheyComeBack: Story = {
  tags: ["!design-system"],
  args: { canPublish: true },
  beforeEach: () => { publishes(() => jsonResponse({ is: "published", rows: [] })); },
  play: async ({ canvas }) => {
    const shown = spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const box = toPublish(canvas);
    await new Promise((done) => setTimeout(done, 1_000));
    await expect(calls("POST")).toEqual([]);
    shown.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await expect(await box.findByRole("button", { name: "Publish 4 changes" })).toBeVisible();
    await expect(calls("POST")).toEqual([{ teamId: "owls", sprint: 2, byItself: true }]);
    shown.mockRestore();
  },
};
/** A teammate pressed it. */
export const TeammatePublishes: Story = {
  args: { canPublish: true, board: pageOf(planned, { publishing: { done: 3, all: 12 } }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Publishing: 3 of 12. It makes one change a second.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Look again" })).toHaveAttribute("aria-disabled", "true");
  },
};
