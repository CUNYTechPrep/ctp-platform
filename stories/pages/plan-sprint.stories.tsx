import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { GoalPage, RolesPage, StartPage, type PlanPageProps } from "../../app/me/team/plan/plan-steps";
import { StandInForPlan } from "../../components/team-plan/sprint-writer";
import { Toaster } from "../../components/ui/sonner";
import type { PublishList, Row } from "../../lib/brainstorm/outgoing";
import type { PickCard, PickPage } from "../../lib/brainstorm/pick";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { OwnSprint } from "../../lib/team-plan/sprints";
import { AT, URL, classes, finished, inTheWay, planning, progress } from "../sprint-data";

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];

/** Five people and four roles, so one sits out. Everyone had something in Sprint 1. */
const five = [["ana", "Ana Lima"], ["ben", "Ben Cole"], ["fatima", "Fatima Mensah"], ["leo", "Leo Park"], ["maya", "Maya Okafor"]].map(([member, name]) => ({ member: member!, name: name!, you: member === "fatima", linked: true }));
const nameOf = (member: string) => five.find((one) => one.member === member)!.name;
const seat = (id: string, name: string, member: string | null, before: string) => ({ id, name, holder: member === null ? null : { member, name: nameOf(member) }, not: [{ member: before, name: nameOf(before), sprint: 1, over: true }] });
/** Who does what, and Leo has nothing yet. */
const DOES: Record<number, string> = { 4: "ana", 5: "ben", 6: "fatima", 7: "maya" };
const work = planning.work && { ...planning.work, weeks: planning.work.weeks.map((week) => ({ ...week, features: week.features.map((one) => ({ ...one, who: DOES[one.number] ? [{ member: DOES[one.number]!, name: nameOf(DOES[one.number]!) }] : [] })) })) };
const owls: OwnSprint = {
  ...planning,
  work,
  people: five,
  tpm: { name: "Fatima Mensah", you: true },
  roles: [seat("TPM", "TPM", "fatima", "ben"), seat("DEVOPS", "DevOps", "leo", "ana"), seat("SECURITY", "Security", "maya", "leo"), seat("PLATFORM", "Platform", null, "fatima")],
  out: [{ id: "SITS_OUT", holder: null, byItself: false, not: [{ member: "maya", name: "Maya Okafor", sprint: 1, over: true }] }],
};
const ready: OwnSprint = { ...owls, needs: null, roles: owls.roles.map((role) => (role.holder ? role : { ...role, holder: { member: "ana", name: "Ana Lima" } })), out: [{ ...owls.out[0]!, holder: { member: "ben", name: "Ben Cole" }, byItself: true }] };

const STEPS = { goal: GoalPage, roles: RolesPage, start: StartPage };
function PlanOf({ step, pick = null, unsent, ...page }: PlanPageProps & { step: keyof typeof STEPS; pick?: PickPage | null; unsent?: number }) {
  const Page = STEPS[step];
  return <Page {...page} pick={pick} unsent={unsent} />;
}

const issue = (number: number, title: string, spot: PickCard["spot"], size: PickCard["size"], more: Partial<PickCard> = {}): PickCard => ({ key: `1#${number}`, number, title, url: `${URL}/issues/${number}`, size, spot, with: [], left: null, changed: false, noAccount: false, ...more });
const cards = [
  issue(4, "Search by name", { member: "ana", week: 5 }, "small"), issue(5, "Sign-in errors", { member: "ben", week: 5 }, null, { with: ["Leo Park"] }), issue(7, "Search by campus", { member: "maya", week: 6 }, "large"), issue(9, "Rooms by floor", { member: null, week: 6 }, "medium"),
  issue(3, "Quiet hours filter", null, "small", { left: 1 }), issue(8, "Photos of a room", null, null),
];
const picking: PickPage = { teamId: "owls", sprint: 2, weeks: [5, 6].map((week) => ({ week, due: classes[week - 1]!.startsAt.toISOString() })), members: five.map(({ member, name, you }) => ({ id: member, name, you })), cards, points: { ana: 1, ben: 2, maya: 4 }, done: 1, waits: 0, publishing: null };
/** Quiet hours filter is in, with Leo, and GitHub doesn't know yet. */
const picked: PickPage = { ...picking, cards: cards.map((card) => (card.number === 3 ? { ...card, spot: { member: "leo", week: 5 }, changed: true } : card)), points: { ...picking.points, leo: 1 }, waits: 2 };
const row: Row = { is: "change", title: "Quiet hours filter", url: `${URL}/issues/3`, does: ["Milestone: Week 5", "Assigned to Leo Park"], text: null, before: null, result: { is: "waiting" } };
const goesOut: PublishList = { is: "list", id: "list", repo: "example-night-owls/study-map", rows: [row], left: [], people: ["Leo Park"] };
/** The server that a story picks with. */
const answers = (step: () => Response, press: () => Response = () => jsonResponse({ is: "published", rows: [{ ...row, result: { is: "done" } }] })) =>
  post.spy.mockImplementation((async (path: string, { method }: RequestInit) => (!path.startsWith("/api/me/team-work") ? jsonResponse({ ok: true }) : !path.endsWith("/publish") ? step() : method === "POST" ? jsonResponse(goesOut) : press())) as never);

const post = createFetchStub(() => jsonResponse({ ok: true }));
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, init.method, JSON.parse(String(init.body)) as unknown]);
const textOf = (more: Record<string, string> = {}) => ({ goal: "Search works for every campus.", away: "Ben on Tuesday", waitsOn: "", ...more });

const meta = {
  title: "Pages/Plan the sprint",
  component: PlanOf,
  args: { step: "goal", frame: { pages, current: "/me/team" }, team: owls, teams: [{ id: "owls", name: "Night Owls" }] },
  parameters: { pathname: "/me/team/plan" },
  beforeEach: () => {
    routerMock.push.mockClear();
    routerMock.refresh.mockClear();
    return post.install();
  },
  decorators: [(Story) => <><Story /><Toaster /></>],
} satisfies Meta<typeof PlanOf>;

export default meta;
type Story = StoryObj<typeof meta>;

/** First: the goal and the work. Saving goes on to the roles. */
export const GoalAndWork: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Plan Sprint 2" })).toBeVisible();
    await expect(canvas.getByText("Weeks 5 and 6. The classes are on Fri, Mar 5 and Fri, Mar 12.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Goal and work" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByText("You're the TPM of Sprint 2. Go through this with your team.")).toBeVisible();
    await expect(canvas.getByText(/Smaller pull requests/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Milestones" })).getByText("Week 5: 2 issues, 3 points")).toBeVisible();
    await expect(canvas.getByText(/^A small feature is 1 point/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Backlog" })).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Quiet hours filter #3Left from Sprint 1", "Photos of a room #8"]);
    const goal = canvas.getByRole("textbox", { name: "Goal" });
    await userEvent.clear(goal);
    await userEvent.type(goal, "Search is fast.");
    // The tabs would lose it, so they ask.
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Roles" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: textOf({ goal: "Search is fast." }), seen: AT, standIn: false }]]));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team/plan/roles?sprint=2"));
  },
};

/** With the app on their repo, the team picks its work right here. */
export const PickTheWork: Story = {
  args: { pick: picking },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("4 issues, 9 points. 1 more is done already")).toBeVisible();
    await expect(canvas.getByText(/^Points each: Ana 1, Ben 2/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "See what goes to GitHub" })).toBeNull();
    // A large one takes the whole sprint.
    await expect(within(canvas.getByLabelText("Due: Search by campus")).getByRole("option", { name: "Week 5, Mar 5" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Quiet hours filter, in this sprint" }));
    const inSprint = within(canvas.getByRole("list", { name: "In this sprint" }));
    await waitFor(() => expect(inSprint.getAllByRole("listitem")).toHaveLength(5));
    await expect(inSprint.getByText("Not on GitHub yet")).toBeVisible();
    // The box is in the other list now, and still has the keyboard.
    await expect(canvas.getByRole("checkbox", { name: "Quiet hours filter, in this sprint" })).toHaveFocus();
    await expect(canvas.getByText("1 issue has something that isn't on GitHub yet.")).toBeVisible();
    await expect(sent()[0]).toMatchObject(["/api/me/team-work", "PUT", { teamId: "owls", sprint: 2, step: { is: "move", card: "1#3", place: { member: null } } }]);
  },
};

/** Who does it, how big it is, and which class it's due by. Each is kept right away. */
export const WhoSizeAndDue: Story = {
  tags: ["!design-system"],
  args: { pick: picking },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText("Who: Rooms by floor"), "leo");
    await userEvent.selectOptions(canvas.getByLabelText("Size: Rooms by floor"), "small");
    await userEvent.selectOptions(canvas.getByLabelText("Due: Search by name"), "6");
    await waitFor(() => expect(sent().map(([, , body]) => (body as { step: unknown }).step)).toEqual([
      { is: "move", card: "1#9", place: { member: "leo", week: 6 } }, { is: "size", card: "1#9", size: "small" }, { is: "move", card: "1#4", place: { member: "ana", week: 6 } },
    ]));
  },
};

/** Two changes in a row are saved one after the other. One that didn't get there takes nothing else back. */
export const TwoInARow: Story = {
  tags: ["!design-system"],
  args: { pick: picking },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const waiting: ((response: Response) => void)[] = [];
    post.spy.mockImplementation((() => new Promise<Response>((done) => waiting.push(done))) as never);
    await userEvent.selectOptions(canvas.getByLabelText("Size: Rooms by floor"), "small");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Quiet hours filter, in this sprint" }));
    const inSprint = within(canvas.getByRole("list", { name: "In this sprint" }));
    await waitFor(() => expect(inSprint.getAllByRole("listitem")).toHaveLength(5));
    await expect(sent()).toHaveLength(1);
    waiting[0]!(jsonResponse({ message: "Rooms by floor is closed on GitHub by now." }, 409));
    await waitFor(() => expect(sent()).toHaveLength(2));
    await expect(canvas.getByLabelText("Size: Rooms by floor")).toHaveValue("medium");
    await expect(inSprint.getAllByRole("listitem")).toHaveLength(5);
    // The list for GitHub is only made once everything is saved.
    await userEvent.click(canvas.getByRole("button", { name: "See what goes to GitHub" }));
    await expect(sent()).toHaveLength(2);
    waiting[1]!(jsonResponse({ is: "pick", page: picked }));
    await waitFor(() => expect(sent().at(-1)?.slice(0, 2)).toEqual(["/api/me/team-work/publish", "POST"]));
    waiting[2]!(jsonResponse(goesOut));
    await expect(await canvas.findByRole("list", { name: "What goes to GitHub" })).toBeVisible();
  },
};

/** What they type while the list is open isn't lost by going on. */
export const TypesWhileTheListIsOpen: Story = {
  tags: ["!design-system"],
  args: { pick: picked },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    await expect(await canvas.findByRole("button", { name: "Go on without it" })).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Goal" }), " Also at night.");
    await expect(canvas.queryByRole("button", { name: "Go on without it" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Save and go on to Roles" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Put 1 change on GitHub" }));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await expect(routerMock.push).not.toHaveBeenCalled();
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toHaveValue("Search works for every campus. Also at night.");
  },
};

/** What they pick while the list is open is saved before the page goes on. */
export const PicksWhileTheListIsOpen: Story = {
  tags: ["!design-system"],
  args: { pick: picked },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    const on = await canvas.findByRole("button", { name: "Go on without it" });
    const waiting: ((response: Response) => void)[] = [];
    post.spy.mockImplementation((() => new Promise<Response>((done) => waiting.push(done))) as never);
    await userEvent.selectOptions(canvas.getByLabelText("Size: Rooms by floor"), "small");
    await userEvent.selectOptions(canvas.getByLabelText("Size: Search by name"), "medium");
    await userEvent.click(on);
    await waitFor(() => expect(waiting).toHaveLength(1));
    waiting[0]!(jsonResponse({ is: "pick", page: picked }));
    await waitFor(() => expect(waiting).toHaveLength(2));
    await expect(routerMock.push).not.toHaveBeenCalled();
    waiting[1]!(jsonResponse({ is: "pick", page: picked }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team/plan/roles?sprint=2"));
  },
};

/** They open another page while the last pick is saved, so it doesn't take them to the roles after that. */
export const LeavesWhileItSaves: Story = {
  tags: ["!design-system"],
  args: { pick: picked },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  render: function Render(args) {
    const [gone, setGone] = useState(false);
    return <><button type="button" onClick={() => setGone(true)}>Another page</button>{!gone && <PlanOf {...args} />}</>;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    const on = await canvas.findByRole("button", { name: "Go on without it" });
    const waiting: ((response: Response) => void)[] = [];
    post.spy.mockImplementation((() => new Promise<Response>((done) => waiting.push(done))) as never);
    await userEvent.selectOptions(canvas.getByLabelText("Size: Rooms by floor"), "small");
    await userEvent.click(on);
    await waitFor(() => expect(waiting).toHaveLength(1));
    await userEvent.click(canvas.getByRole("button", { name: "Another page" }));
    waiting[0]!(jsonResponse({ is: "pick", page: picked }));
    await new Promise((done) => setTimeout(done, 50));
    await expect(routerMock.push).not.toHaveBeenCalled();
  },
};

/** Anyone on the team can pick, so whoever isn't the TPM sees what goes to GitHub before they go on too. */
export const SomeoneElsePicks: Story = {
  tags: ["!design-system"],
  args: { pick: picked, team: { ...owls, tpm: { name: "Ana Lima", you: false } } },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: "Go on to Roles" }));
    await expect(await canvas.findByRole("button", { name: "Go on without it" })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Go on to Roles" })).toBeNull();
  },
};

/** What the server refuses goes back to how it was, and it says why. */
export const PickRefused: Story = {
  tags: ["!design-system"],
  args: { pick: picking },
  beforeEach: () => { answers(() => jsonResponse({ message: "Search by name is closed on GitHub by now." }, 409)); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Search by name, in this sprint" }));
    await expect(await within(document.body).findByText("Search by name is closed on GitHub by now.")).toBeInTheDocument();
    await expect(within(canvas.getByRole("list", { name: "In this sprint" })).getByRole("checkbox", { name: "Search by name, in this sprint" })).toBeChecked();
  },
};

/** Going on shows what goes to GitHub first, and one press sends exactly that. */
export const WorkGoesToGitHub: Story = {
  args: { pick: picked },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^2 cards on your board in Brainstorm have more/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    await expect(await canvas.findByRole("list", { name: "What goes to GitHub" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Go on without it" })).toBeVisible();
    // The list has the buttons that go on now. The other one is back once there's something to save.
    await expect(canvas.queryByRole("button", { name: "Save and go on to Roles" })).toBeNull();
    await expect(routerMock.push).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Put 1 change on GitHub" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team/plan/roles?sprint=2"));
    await expect(sent().at(-1)).toEqual(["/api/me/team-work/publish", "PUT", { list: "list" }]);
  },
};

/** When something didn't get there they stay, and see which. */
export const WorkNotAllThere: Story = {
  args: { pick: picked },
  beforeEach: () => { answers(() => jsonResponse({ is: "pick", page: picked }), () => jsonResponse({ is: "published", rows: [{ ...row, result: { is: "skipped", note: "Someone changed it on GitHub after you looked: it's in Week 6 now." } }] })); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Put 1 change on GitHub" }));
    await expect(await canvas.findByText(/Someone changed it on GitHub after you looked/)).toBeVisible();
    await expect(routerMock.push).not.toHaveBeenCalled();
  },
};

/** Signed out since the page opened. The page isn't asked for again, so the goal that they typed stays. */
export const PickSignedOut: Story = {
  tags: ["!design-system"],
  args: { pick: picking },
  beforeEach: () => { answers(() => jsonResponse({ message: "You're signed out." }, 401)); },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Goal" }), " Also at night.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Search by name, in this sprint" }));
    await expect(await within(document.body).findByText("You're signed out.")).toBeInTheDocument();
    await expect(routerMock.refresh).not.toHaveBeenCalled();
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toHaveValue("Search works for every campus. Also at night.");
  },
};

/** GitHub can't show who has it, so nothing waits to go there. */
export const SomeoneWithoutGitHub: Story = {
  tags: ["!design-system"],
  args: { pick: { ...picking, cards: cards.map((card) => (card.number === 9 ? { ...card, spot: { member: "leo", week: 6 }, noAccount: true } : card)) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Leo Park has no GitHub account here, so GitHub shows nobody")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "See what goes to GitHub" })).toBeNull();
  },
};

/** The first sprint of a new project has nothing to pick yet. */
export const NoIssuesYet: Story = {
  tags: ["!design-system"],
  args: { pick: { ...picking, cards: [], points: {}, done: 0 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Nothing yet. Tick something in the Backlog.")).toBeVisible();
    await expect(canvas.getByText(/^It's empty/)).toBeVisible();
  },
};

/** With nothing typed there's nothing to save, and the button only goes on. */
export const NothingToSave: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Save and go on to Roles" }));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team/plan/roles?sprint=2"));
    await expect(post.spy).not.toHaveBeenCalled();
  },
};

/** A teammate saved the plan first. It stays on the page, and asks which one to keep. */
export const SomeoneSavedFirst: Story = {
  render: function Render(args) {
    const [team, setTeam] = useState(args.team);
    return (
      <>
        <button type="button" onClick={() => setTeam({ ...args.team, plan: { text: textOf({ goal: "Theirs", away: "Ben on Friday" }), at: "2027-03-02T21:00:00.000Z", by: "Ben Cole" } })}>The page gets newer</button>
        <PlanOf {...args} team={team} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const goal = canvas.getByRole("textbox", { name: "Goal" });
    await userEvent.clear(goal);
    await userEvent.type(goal, "Mine");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Ben Cole saved this plan while you were typing.");
    await expect(goal).toHaveValue("Mine");
    await expect(canvas.getByRole("button", { name: "Save and go on to Roles" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Use the new one" }));
    await expect(goal).toHaveValue("Theirs");
    await expect(goal).toHaveFocus();
  },
};

/** They pressed Save, and a teammate was first. The button can't be pressed then, so the keyboard goes to what it says, and on to the box. */
export const SomeoneSavedFirstByKeyboard: Story = {
  ...SomeoneSavedFirst,
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const goal = canvas.getByRole("textbox", { name: "Goal" });
    await userEvent.clear(goal);
    await userEvent.type(goal, "Mine");
    canvas.getByRole("button", { name: "Save and go on to Roles" }).focus();
    // Without the mouse, so the page is what takes the place away.
    canvas.getByRole("button", { name: "The page gets newer" }).click();
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveFocus());
    await userEvent.tab();
    await expect(canvas.getByRole("button", { name: "Keep what I typed" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(goal).toHaveFocus();
    await expect(goal).toHaveValue("Mine");
  },
};

/** A teammate finished the sprint while they typed. The box is gone, so the keyboard goes to what they typed. */
export const FinishedWhileTheyTyped: Story = {
  tags: ["!design-system"],
  render: function Render(args) {
    const [now, setNow] = useState(args.team);
    return (
      <>
        <button type="button" onClick={() => setNow({ ...owls, stage: "finished", over: true, open: { plan: false, retro: false } })}>Someone finishes it</button>
        <PlanOf {...args} team={now} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Goal" }), " Also at night.");
    canvas.getByRole("button", { name: "Save and go on to Roles" }).focus();
    // Without the mouse, so the page is what takes the place away.
    canvas.getByRole("button", { name: "Someone finishes it" }).click();
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveFocus());
    await expect(canvas.getByRole("alert")).toHaveTextContent("What you typed in the plan isn't saved");
    await expect(canvas.getByText("Search works for every campus. Also at night.")).toBeVisible();
  },
};

/** Keeping what they typed only keeps the box on this page. Ben changed another one meanwhile, and that stays. */
export const KeepsTheirsToo: Story = {
  ...SomeoneSavedFirst,
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByRole("textbox", { name: "Goal" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Goal" }), "Mine");
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await userEvent.click(canvas.getByRole("button", { name: "Keep what I typed" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save and go on to Roles" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: textOf({ goal: "Mine", away: "Ben on Friday" }), seen: "2027-03-02T21:00:00.000Z", standIn: false }]]));
  },
};

/** Second: a role is a row, with whose turn it isn't. Someone who has another one gives it up when they're picked. */
export const Roles: Story = {
  args: { step: "roles" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("combobox")).toHaveLength(5);
    await expect(canvas.getByText("Not Ben, who had it in Sprint 1")).toBeVisible();
    await expect(canvas.getByText("Not Maya, who sat out in Sprint 1")).toBeVisible();
    await expect(canvas.getByText("Platform is empty, so the sprint can't start yet.")).toBeVisible();
    await userEvent.click(canvas.getByRole("combobox", { name: "Platform in Sprint 2" }));
    const list = within(await within(document.body).findByRole("listbox"));
    await expect(list.getAllByRole("option").map((one) => one.textContent)).toEqual(["Nobody yet", "Ana Lima", "Ben Cole", "Fatima Mensah (you) Platform in Sprint 1", "Leo Park has DevOps now", "Maya Okafor has Security now"]);
    await expect(list.getByRole("option", { name: /Fatima/ })).toHaveAttribute("aria-disabled", "true");
    await expect(list.getByRole("option", { name: /Leo/ })).toHaveAccessibleDescription("has DevOps now");
    await userEvent.click(list.getByRole("option", { name: /Leo/ }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-roles", "PUT", { teamId: "owls", sprint: 2, role: "PLATFORM", member: "leo", seen: null, gives: ["DEVOPS"] }]]));
    await expect(await within(document.body).findByText("Leo Park has Platform in Sprint 2, and DevOps is empty now")).toBeInTheDocument();
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
    await expect(canvas.getByRole("textbox", { name: "Who's away" })).toHaveValue("Ben on Tuesday");
    await expect(canvas.getByRole("link", { name: "Back to Goal and work" })).toHaveAttribute("href", "/me/team/plan?sprint=2");
  },
};

/** The address keeps the sprint that's on the page, so a note that isn't saved stays when a teammate finishes that sprint. */
export const KeepsTheSprint: Story = {
  tags: ["!design-system"],
  args: { step: "roles" },
  beforeEach: () => {
    const before = window.location.href;
    window.history.replaceState(null, "", "/me/team/plan/roles?team=owls");
    return () => window.history.replaceState(null, "", before);
  },
  play: async () => {
    await waitFor(() => expect(window.location.search).toBe("?team=owls&sprint=2"));
  },
};

/** Every role has someone, so whoever is left sits out. Nobody has to pick that. */
export const SitsOutByItself: Story = {
  args: { step: "roles", team: ready },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    await expect(canvas.getByText("Everyone else has a role")).toBeVisible();
  },
};

/** Whoever was picked to sit out left the team. It says so, and the team picks someone else. */
export const SomeoneWhoLeftSatOut: Story = {
  args: { step: "roles", team: { ...owls, out: [{ ...owls.out[0]!, holder: { member: null, name: "Gus Hale" }, not: [] }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("combobox", { name: "Sitting out in Sprint 2" });
    await expect(box).toHaveTextContent("Gus Hale (not on the team now)");
    await userEvent.click(box);
    await userEvent.click(await within(document.body).findByRole("option", { name: "Ben Cole" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-roles", "PUT", { teamId: "owls", sprint: 2, role: "SITS_OUT", member: "ben", seen: "left", gives: [] }]]));
    await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
  },
};

/** Fewer people than roles: nobody sits out, and some have two. */
export const ASmallTeam: Story = {
  args: { step: "roles", team: planning },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("combobox")).toHaveLength(4);
    await expect(canvas.queryByText("Sitting out")).toBeNull();
    await expect(canvas.getByText(/^Your team has fewer people than roles/)).toBeVisible();
  },
};

/** It was finished in the hour before its last class, so nothing in it can change. */
export const RolesOfAFinishedSprint: Story = {
  tags: ["!design-system"],
  args: { step: "roles", team: { ...owls, stage: "finished", needs: null, open: { plan: false, retro: false }, out: [{ ...owls.out[0]!, holder: { member: "ben", name: "Ben Cole" } }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("combobox")).toBeNull();
    await expect(canvas.getByText("Ben Cole")).toBeVisible();
  },
};

/** After its last class a role that's still empty can be filled in, and the others stay. */
export const RolesAfterTheSprint: Story = {
  args: { step: "roles", team: { ...progress, people: five, over: true, open: { plan: false, retro: true }, roles: owls.roles.map((role) => ({ ...role, not: [] })), out: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("combobox")).toHaveLength(1);
    await expect(canvas.getByText(/earns no badge/)).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
  },
};

/** Third: one role is empty, and that's the only thing that holds the start back. */
export const HeldBack: Story = {
  args: { step: "start", team: { ...owls, waits: inTheWay, nudge: { all: classes[5]!.startsAt, by: classes[4]!.startsAt, first: { title: "Rooms by floor", url: `${URL}/issues/9`, waitedFor: true } } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = within(canvas.getByRole("region", { name: "Ready to start?" })).getAllByRole("listitem");
    await expect(rows.map((row) => /Done$|Still open$/.exec(row.textContent)?.[0])).toEqual(["Done", "Done", "Still open"]);
    await expect(rows[1]).toHaveTextContent("5 issues, 11 points. Leo has nothing yet.");
    await expect(rows[2]).toHaveTextContent("Platform is still empty, and Ana and Ben have nothing yet.");
    await expect(canvas.getByRole("link", { name: "Fill the roles" })).toHaveAttribute("href", "/me/team/plan/roles?sprint=2");
    await expect(canvas.getByRole("button", { name: "Start the sprint" })).toBeDisabled();
    await expect(canvas.getByText("Platform is empty, so the sprint can't start yet.")).toBeVisible();
    await expect(canvas.getByText(/^With every role filled, it starts by itself at class on .* With one still empty, it waits for you\.$/)).toBeVisible();
    // The rest is worth a look, and stops nobody.
    await expect(canvas.getByText("Everything is due Mar 12. Which one could be done by Mar 5?")).toBeVisible();
    await expect(canvas.getByText("One feature is large. Can you split it?")).toBeVisible();
    const box = within(canvas.getByRole("group", { name: "Features in each other's way" }));
    await expect(box.getAllByRole("listitem")[0]).toHaveTextContent("Day Larks can't start Readings by room until you finish Rooms by floor, and both are due Mar 12.");
    await userEvent.click(box.getAllByText("Three ways out")[0]!);
    await expect(box.getByText(/^Ask Day Larks to leave/)).toHaveTextContent("Ask Day Larks to leave Readings by room for later: take off its milestone on GitHub, and it goes to the Backlog.");
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Save the plan" }));
    await waitFor(() => expect(sent()).toEqual([["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: textOf({ waitsOn: "The buildings" }), seen: AT, standIn: false }]]));
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
  },
};

/** Every role has someone, and one of them has to change. */
export const OneRoleTooMany: Story = {
  tags: ["!design-system"],
  args: { step: "start", team: { ...ready, needs: "Ana Lima has TPM and Platform. Give one to someone else first." } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Change the roles" })).toHaveAttribute("href", "/me/team/plan/roles?sprint=2");
    await expect(canvas.getByRole("button", { name: "Start the sprint" })).toBeDisabled();
  },
};

/** They went on without putting their picks on GitHub. The page counts what's there, and says that something isn't. */
export const PicksNotOnGitHub: Story = {
  tags: ["!design-system"],
  args: { step: "start", team: ready, unsent: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^2 issues have something you picked that isn't on GitHub yet\. This page goes by what's there now\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Put it on GitHub" })).toHaveAttribute("href", "/me/team/plan?sprint=2");
  },
};

/** Everything is there. Starting saves what's typed first, and goes to the team's page. */
export const ReadyToStart: Story = {
  args: { step: "start", team: ready },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Fatima is TPM, Leo has DevOps, Maya has Security, and Ana has Platform. Ben sits out.")).toBeVisible();
    await expect(canvas.getByText(/^Nobody has to press start: it starts by itself at class on /)).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Start the sprint" }));
    await waitFor(() => expect(sent()).toEqual([
      ["/api/me/team-sprint", "PUT", { teamId: "owls", sprint: 2, part: "plan", text: textOf({ waitsOn: "The buildings" }), seen: AT, standIn: false }],
      ["/api/me/team-sprint", "POST", { teamId: "owls", sprint: 2, standIn: false, step: "start" }],
    ]));
    await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith("/me/team?sprint=2&team=owls"));
  },
};

/** The plan is saved and the start isn't, so the page gets the saved plan. The next save would clash with it otherwise. */
export const SavedAndNotStarted: Story = {
  tags: ["!design-system"],
  args: { step: "start", team: ready },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    post.spy.mockImplementation(async (_input, init) => (init?.method === "POST" ? jsonResponse({}, 503) : jsonResponse({ ok: true })));
    await userEvent.type(canvas.getByRole("textbox", { name: "Waiting on another team" }), "The buildings");
    await userEvent.click(canvas.getByRole("button", { name: "Start the sprint" }));
    await waitFor(() => expect(sent().map(([, method]) => method)).toEqual(["PUT", "POST"]));
    await expect(await within(document.body).findByText("The plan is saved, and the sprint didn't start")).toBeInTheDocument();
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    await expect(routerMock.push).not.toHaveBeenCalled();
  },
};

/** Nothing is written down yet. Only the roles have to be there. */
export const NothingYet: Story = { args: { step: "start", team: { ...owls, tpm: null, plan: null, tryNow: null, work: null, needs: "TPM, DevOps, Security, and Platform are empty, so the sprint can't start yet.", roles: owls.roles.map((role) => ({ ...role, holder: null, not: [] })), out: [{ ...owls.out[0]!, not: [] }] } } };

/** Someone who isn't the TPM can pick roles and reads the rest. They can do it when the TPM isn't there, and still do on the next page. */
export const SomeoneElse: Story = {
  args: { team: { ...owls, tpm: { name: "Ana Lima", you: false } } },
  render: function Render(args) {
    const [step, setStep] = useState(args.step);
    return (
      <StandInForPlan>
        <button type="button" onClick={() => setStep("start")}>The next page</button>
        <PlanOf key={step} {...args} step={step} />
      </StandInForPlan>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.getByText("Search works for every campus.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Go on to Roles" })).toHaveAttribute("href", "/me/team/plan/roles?sprint=2");
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll do it" }));
    // The button is gone, and the keyboard stays here.
    await expect(canvas.getByText(/^You're doing this for Ana Lima/)).toHaveFocus();
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toHaveValue("Search works for every campus.");
    await userEvent.click(canvas.getByRole("button", { name: "The next page" }));
    await expect(canvas.getByText("You're doing this for Ana Lima. Your name is next to what you write.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Waiting on another team" })).toBeVisible();
  },
};

/** The sprint is on, and its plan can still change. */
export const WhileItRuns: Story = {
  args: { step: "start", team: { ...progress, waits: inTheWay } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "The plan of Sprint 2" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Start the sprint" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Save the plan" })).toBeVisible();
  },
};

/** Once it's finished the plan is there to read. */
export const AfterItsEnd: Story = {
  args: { team: finished },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This sprint is finished, so its plan stays as it is.")).toBeVisible();
    for (const role of ["textbox", "combobox", "button"] as const) await expect(within(canvasElement).queryByRole(role, { name: /goal|save|start/i })).toBeNull();
  },
};

/** Nobody plans it yet. It says when. */
export const NextSprint: Story = {
  args: { step: "roles", team: { ...owls, sprint: 3, sprints: [1, 2, 3], coming: { opens: classes[5]!.startsAt }, weeks: [7, 8], starts: classes[6]!.startsAt, ends: classes[7]!.startsAt, canStart: false, tryNow: null, open: { plan: false, retro: false } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You plan this sprint in class on Fri, Mar 12. Until then, ideas go in the Backlog.")).toBeVisible();
    await expect(canvas.queryByRole("combobox")).toBeNull();
    await expect(canvas.getByText("Leo Park")).toBeVisible();
  },
};

/** A partner's repo never has the app, so nothing from GitHub is here, and the page doesn't say that something is missing. */
export const PartnersTeam: Story = {
  args: { team: { ...owls, partner: true, work: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("textbox", { name: "Goal" })).toBeVisible();
    await expect(canvas.getByRole("form", { name: "Plan of Sprint 2" })).not.toHaveTextContent(/GitHub|Backlog|[Mm]ilestone/);
  },
};

/** On two teams, each page says which one it's about, and keeps it. */
export const OnTwoTeams: Story = {
  args: { step: "roles", teams: [{ id: "owls", name: "Night Owls" }, { id: "larks", name: "Day Larks" }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("navigation", { name: "Teams" })).getByRole("link", { name: "Day Larks" })).toHaveAttribute("href", "/me/team/plan/roles?sprint=2&team=larks");
    await expect(canvas.getByRole("link", { name: "Start" })).toHaveAttribute("href", "/me/team/plan/start?sprint=2&team=owls");
  },
};
