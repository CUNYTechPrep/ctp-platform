import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { HowItSaves, weekSummary, WeekItems } from "@/components/homework/week-list";
import type { HomeworkWeek } from "@/lib/homework/fellow";

const meta = {
  title: "Homework/WeekItems",
  component: WeekItems,
  args: {
    week: {
      week: 1,
      due: new Date("2027-02-05T20:00:00Z"),
      current: true,
      items: [
        { slug: "longest-name", title: "The longest name on the list", kind: "CODE", quiz: false, progress: "turned-in", shared: true, interviewPrep: false, optional: false },
        { slug: "thirsty-plants", title: "Which plants are thirsty?", kind: "CODE", quiz: false, progress: "turned-in-late", shared: false, interviewPrep: false, optional: false },
        { slug: "library-hold", title: "Holding a library book", kind: "WRITING", quiz: false, progress: "started", shared: false, interviewPrep: false, optional: false },
        { slug: "watch-the-talk", title: "Watch the talk", kind: "TICK", quiz: false, progress: "not-started", shared: false, interviewPrep: false, optional: false },
      ],
      waiting: [],
    },
  },
} satisfies Meta<typeof WeekItems>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Which plants are thirsty?" })).toHaveAttribute("href", "/homework/week/1/thirsty-plants");
    await expect(canvas.getByText("Turned in late")).toBeVisible();
    const picked = canvas.getAllByRole("listitem").filter((item) => within(item).queryByText("Picked to share in class"));
    await expect(picked).toHaveLength(1);
    await expect(picked[0]).toHaveTextContent("The longest name on the list");
    const filled = [...canvasElement.querySelectorAll('[data-slot="route-stop"]')].map((stop) => stop.getAttribute("data-done"));
    await expect(filled).toEqual(["true", "true", "false", "false"]);
  },
};

/** A pitch or a ranking doesn't save by itself, so a week that has one says so. */
export const WithProjectPitches: Story = {
  args: { week: { ...meta.args.week, items: [...meta.args.week.items, { slug: "project-pitches", title: "Pitch and rank projects", kind: "PITCH", quiz: false, progress: "not-started", shared: false, interviewPrep: false, optional: false, closes: { pitches: new Date("2027-02-05T22:00:00Z"), votes: new Date("2027-02-07T22:00:00Z") } }] }, now: new Date("2027-02-03T15:00:00Z") },
  render: (args) => (
    <>
      <HowItSaves items={args.week.items} />
      <WeekItems {...args} />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Your work saves as you go, apart from a project pitch or ranking\. Those you save yourself\.$/)).toBeVisible();
    await expect(within(canvasElement).getByText("Pitches close Friday at 5:00 PM. Rankings close Sunday at 5:00 PM.")).toBeVisible();
  },
};

/** Something they ranked was withdrawn or hidden, and votes are still open. */
export const PickAgain: Story = {
  args: { ...WithProjectPitches.args, week: { ...meta.args.week, items: [{ ...WithProjectPitches.args!.week!.items.at(-1)!, progress: "turned-in", pickAgain: true }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("A project you picked or pitched isn't on the list anymore. Open this and rank your choices.")).toBeVisible();
  },
};

export const WithoutProjectPitches: Story = {
  render: (args) => <HowItSaves items={args.week.items} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Your work saves as you go\.$/)).toBeVisible();
  },
};

/** What a TA or an instructor sees: the same list, without anyone's progress. */
export const Looking: Story = { args: { showProgress: false } };

const twoParts: HomeworkWeek = {
  week: 2,
  due: new Date("2027-02-12T20:00:00Z"),
  current: true,
  items: [{ slug: "sort-the-shelf", title: "Sort the shelf", kind: "REPO", quiz: false, progress: "not-started", shared: false, interviewPrep: true, optional: false }],
  waiting: [{ week: 1, slug: "tidy-notes", title: "Notes that go missing", optional: false }],
};

/** Someone on a team without a project who hasn't turned in Part 1. Nothing here says what Part 2 is. */
export const PartTwoNotOpen: Story = {
  args: {
    week: twoParts,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Interview Prep Task")).toBeVisible();
    await expect(canvas.getByText("Not open yet")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Notes that go missing" })).toHaveAttribute("href", "/homework/week/1/tidy-notes");
  },
};

const optionalWeek: HomeworkWeek = {
  ...twoParts,
  items: twoParts.items.map((item) => ({ ...item, optional: true })),
  waiting: twoParts.waiting.map((first) => ({ ...first, optional: true })),
};

/** The same week for someone with a project: they may do it, and nothing about it is due. */
export const OptionalTask: Story = {
  args: { week: optionalWeek },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Interview Prep Task")).toBeVisible();
    await expect(canvas.getAllByText("Optional")).toHaveLength(2);
    await expect(canvas.queryByText("Not started")).toBeNull();
    await expect(weekSummary(optionalWeek, true)).toBe("Everything here is optional.");
    // Also when all there is doesn't open yet, and not when there's nothing.
    const waiting = [{ week: 1, slug: "tidy-notes", title: "Notes that go missing", optional: true }];
    await expect(weekSummary({ ...optionalWeek, items: [], waiting }, true)).toBe("Everything here is optional.");
    await expect(weekSummary({ ...optionalWeek, items: [], waiting: [] }, true)).toMatch(/^Due /);
    await expect(weekSummary({ ...optionalWeek, items: [...optionalWeek.items, ...meta.args.week.items] }, true)).toMatch(/2 of 4 turned in or excused/);
  },
};

const quiz = { slug: "warm-up", title: "Warm-up", kind: "QUESTIONS" as const, quiz: true, progress: "not-started" as const, shared: false, interviewPrep: false, optional: false };

/** A quiz has no due date, so it doesn't look like it's due with the rest. */
export const WithAQuiz: Story = {
  args: { week: { ...meta.args.week, items: [quiz, { ...quiz, slug: "last-quiz", title: "Last quiz", progress: "turned-in" }, { ...quiz, slug: "other-quiz", title: "A quiz of their old section", progress: "started", notOut: true }, ...meta.args.week.items] } },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    // Not on one that's in, or that isn't open for them.
    await expect(canvas.getAllByText("Quiz. Open until your instructor closes it")).toHaveLength(1);
    await expect(canvas.getAllByText("Quiz")).toHaveLength(2);
    await expect(weekSummary({ ...args.week, items: [quiz] }, true)).toBe("Only a quiz. 0 of 1 turned in or excused.");
    await expect(weekSummary(args.week, true)).toMatch(/^Due /);
  },
};

/** Someone joined their team so late that no class is left that gives them time for the tour. */
export const TourWithoutADueDate: Story = {
  args: { week: { ...meta.args.week, items: [{ slug: "team-tour", title: "A tour of your team", kind: "TOUR", quiz: false, progress: "not-started", shared: false, interviewPrep: false, optional: false, ownDue: null }] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No due date yet, because you joined your team later.")).toBeVisible();
  },
};
