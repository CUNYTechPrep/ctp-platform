import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ProblemView } from "../../app/homework/week/[week]/[slug]/problem-view";
import { LatestAnswer } from "../../components/homework/latest-work";
import type { KeptAnswerProps } from "../../components/homework/kept-answer";
import { ProblemText } from "../../components/homework/problem-text";
import type { TurnInView } from "../../components/homework/turn-in";
import type { Send } from "../../lib/homework/draft-saver";
import type { HomeworkWeek, WeekItem } from "../../lib/homework/fellow";
import type { Runner } from "../../lib/runner/client";
import { SAMPLE_STARTER, SAMPLE_TESTS } from "../../lib/runner/sample";

const DUE = new Date("2027-03-12T20:00:00Z");
const NOW = new Date("2027-03-08T15:00:00Z");
const LATE = new Date("2027-03-13T15:00:00Z");
const DUE_IN_WORDS = "Friday, March 12 at 3:00 PM";

const item = (slug: string, title: string, rest: Partial<WeekItem>): WeekItem => ({ slug, title, kind: "CODE", quiz: false, progress: "not-started", shared: false, interviewPrep: false, optional: false, ...rest });
const week: HomeworkWeek = {
  week: 5,
  due: DUE,
  current: true,
  waiting: [],
  items: [item("nearest-room", "Nearest open room", { progress: "started" }), item("wrong-place", "Report a wrong place", { kind: "WRITING", drawn: true }), item("self-advocacy-5", "Self-advocacy, week 5", { kind: "ENTRY" })],
};
/** The same week, with some of it further along. */
const weekWith = (progress: Record<string, WeekItem["progress"]>): HomeworkWeek => ({ ...week, items: week.items.map((one) => ({ ...one, progress: progress[one.slug] ?? one.progress })) });

const problem = { slug: "nearest-room", title: "Nearest open room", kind: "CODE" as const, quiz: false, diagrams: "NONE" as const, due: DUE, optional: false, shared: null };
const turnIn: TurnInView = { turnedIn: null, due: DUE_IN_WORDS, pastDue: false, tick: false, excuse: null };

const send = fn<Send>();
const post = fn<NonNullable<KeptAnswerProps["post"]>>();
const makeRunner = (): Runner => ({ warm: () => {}, dispose: () => {}, run: () => ({ ended: new Promise<never>(() => {}), stop: () => {} }) });
const answer: KeptAnswerProps = {
  title: problem.title,
  itemId: "nearest-room",
  versionId: "v1",
  userId: "me",
  updatedAt: "2027-03-08T12:00:00.000Z",
  saveId: "other.1",
  mode: "work",
  code: { drafts: SAMPLE_STARTER, tests: SAMPLE_TESTS, language: "typescript", testsFolded: true },
  drawing: null,
  body: "",
  maxLength: 50_000,
  entry: null,
  interview: { hints: [], sent: 0, out: null, common: null, stuck: null, done: null, closed: false },
  hints: null,
  toClaude: true,
  turnIn,
  beside: <ProblemText>Someone opens the map and wants to sit down now. Give them the open room that is closest.</ProblemText>,
  send,
  post,
  makeRunner,
};

type Args = Omit<Parameters<typeof ProblemView>[0], "children"> & { answer: KeptAnswerProps | null };
const Page = ({ answer: work, turnIn: view, ...page }: Args) => (
  <ProblemView {...page} turnIn={view}>
    {(title) => (work && view ? <LatestAnswer {...work} turnIn={view} heading={title} /> : title)}
  </ProblemView>
);

const meta = {
  title: "Pages/Homework problem",
  component: Page,
  args: { week, problem, progress: "started", turnIn, now: NOW, answer },
  parameters: { pathname: "/homework/week/5/nearest-room" },
  beforeEach: () => {
    send.mockReset();
    send.mockResolvedValue({ updatedAt: "2027-03-08T15:00:01.000Z" });
    post.mockReset();
    post.mockResolvedValue({ status: 200, data: { updatedAt: "2027-03-08T15:00:02.000Z" } });
  },
} satisfies Meta<typeof Page>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The bar has the week's homework as steps and the button that turns this one in. The title is above the problem. */
export const CodingProblem: Story = {
  play: async ({ canvas }) => {
    const steps = within(canvas.getByRole("navigation", { name: "Homework of Week 5" }));
    await expect(steps.getByRole("link", { name: "Coding" })).toHaveAttribute("aria-current", "step");
    await expect(steps.getByRole("link", { name: /^Design/ })).toHaveAttribute("href", "/homework/week/5/wrong-place");
    await expect(steps.getByRole("link", { name: /^Weekly entry/ })).toHaveAttribute("href", "/homework/week/5/self-advocacy-5");
    const title = canvas.getByRole("heading", { level: 1, name: "Nearest open room" });
    await expect(canvas.getByRole("link", { name: "Week 5" })).toHaveAttribute("href", "/homework?week=5#week-5");
    await expect(canvas.getByText(/^Due Fri, Mar 12/)).toBeVisible();
    await expect(canvas.getByText(`Once you turn it in, you can keep changing it until ${DUE_IN_WORDS}.`)).toBeVisible();
    const [atTitle, atChat, atCode] = [title, canvas.getByRole("log", { name: "Chat with the interviewer" }), canvas.getByRole("group", { name: /language/i })].map((part) => part.getBoundingClientRect());
    await expect(atTitle!.bottom).toBeLessThan(atChat!.top);
    if (window.innerWidth >= 1024) await expect(atCode!.top).toBeLessThan(atChat!.top);
    await expect(canvas.getAllByRole("button", { name: "Turn it in" })).toHaveLength(1);
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
  },
};

/** What they typed a moment ago is saved first, and what went wrong is under the title. */
export const TurningItIn: Story = {
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByLabelText("Your code").closest("[inert]")).toBeNull());
    await userEvent.type(canvas.getByLabelText("Your code"), "// mine ");
    post.mockResolvedValueOnce({ status: 503, data: { message: "That didn't work. Try again in a moment." } });
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Try again in a moment.");
    await expect(send).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    await waitFor(() => expect(canvas.queryByRole("alert")).toBeNull());
    await expect(post).toHaveBeenLastCalledWith("/api/homework/items/nearest-room/submit", expect.objectContaining({ expectedUpdatedAt: "2027-03-08T15:00:01.000Z", openedBy: "me", lateIsFine: false }));
  },
};

/** A design problem, with the coding turned in. One chat is about the problem and the drawing. */
export const DesignProblem: Story = {
  args: {
    week: weekWith({ "nearest-room": "turned-in-late" }),
    problem: { ...problem, slug: "wrong-place", title: "Report a wrong place", kind: "WRITING", diagrams: "ALL" },
    answer: { ...answer, title: "Report a wrong place", itemId: "wrong-place", code: null, drawing: { answers: [], type: "system" }, beside: <ProblemText>Draw the parts, and say what goes between them.</ProblemText> },
  },
  parameters: { pathname: "/homework/week/5/wrong-place" },
  play: async ({ canvas }) => {
    const steps = within(canvas.getByRole("navigation", { name: "Homework of Week 5" }));
    await expect(steps.getByRole("link", { name: "Coding (done)" })).toHaveAttribute("href", "/homework/week/5/nearest-room");
    await expect(steps.getByRole("link", { name: "Design" })).toHaveAttribute("aria-current", "step");
    await expect(canvas.getAllByRole("log")).toHaveLength(1);
    await expect(canvas.getByRole("heading", { name: "Palette" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Turn it in" })).toBeEnabled();
  },
};

/** After the due date the bar's button asks first. */
export const PastDue: Story = {
  args: { week: weekWith({ "nearest-room": "past-due" }), progress: "past-due", now: LATE, turnIn: { ...turnIn, pastDue: true } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Was due Fri, Mar 12/)).toBeVisible();
    await expect(canvas.getByText("It's past due, so it'll be marked late.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn it in" }));
    const page = within(document.body);
    const dialog = within(await page.findByRole("dialog", { name: "Turn this in late?" }));
    await expect(post).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Keep working" }));
    await waitFor(() => expect(page.queryByRole("dialog")).toBeNull());
    await expect(post).not.toHaveBeenCalled();
  },
};

/** It's in and can still change, so the button is gone and a line says until when. */
export const TurnedIn: Story = {
  args: { week: weekWith({ "nearest-room": "turned-in" }), progress: "turned-in", problem: { ...problem, shared: { note: "Walk us through your loop." } }, turnIn: { ...turnIn, turnedIn: "Monday, March 8 at 9:30 AM" } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^Turned in Monday, March 8 at 9:30 AM. You can keep changing it until/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Turn it in" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
    await expect(canvas.getByRole("note")).toHaveTextContent("Your answer was picked to share in class");
  },
};

const quiz = { ...problem, slug: "park-quiz", title: "Quiz: the park", kind: "QUESTIONS" as const, quiz: true, due: null };

/** A quiz has no due date, and the bar doesn't make one up. One they missed can't be turned in anymore. */
export const MissedQuiz: Story = {
  args: { week: { ...week, items: [item("park-quiz", "Quiz: the park", { kind: "QUESTIONS", quiz: true, progress: "past-due" }), ...week.items] }, problem: { ...quiz, due: DUE }, progress: "past-due", now: LATE, says: `Closed ${DUE_IN_WORDS}.`, turnIn: null, answer: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(`Closed ${DUE_IN_WORDS}.`)).toBeVisible();
    await expect(canvas.queryByText(/^Was due/)).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Turn it in" })).toBeNull();
  },
};

/** Part 2 of an Interview Prep Task waits for Part 1. The step says that it's coming, and nothing about what it is. */
export const PartTwoNotOpen: Story = {
  args: { week: { ...week, waiting: [{ week: 4, slug: "tidy-notes", title: "Notes that go missing", optional: false }] } },
  play: async ({ canvas }) => {
    const steps = within(canvas.getByRole("navigation", { name: "Homework of Week 5" }));
    await expect(steps.getAllByRole("listitem")).toHaveLength(4);
    await expect(steps.queryByRole("link", { name: /Part 2/ })).toBeNull();
  },
};
