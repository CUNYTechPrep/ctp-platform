import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { HowItSaves, WeekItems } from "@/components/homework/week-list";

const meta = {
  title: "Homework/WeekItems",
  component: WeekItems,
  args: {
    week: {
      week: 1,
      due: new Date("2027-02-05T20:00:00Z"),
      current: true,
      items: [
        { slug: "longest-name", title: "The longest name on the list", kind: "CODE", quiz: false, progress: "turned-in", shared: true, interviewPrep: false },
        { slug: "thirsty-plants", title: "Which plants are thirsty?", kind: "CODE", quiz: false, progress: "turned-in-late", shared: false, interviewPrep: false },
        { slug: "library-hold", title: "Holding a library book", kind: "WRITING", quiz: false, progress: "started", shared: false, interviewPrep: false },
        { slug: "watch-the-talk", title: "Watch the talk", kind: "TICK", quiz: false, progress: "not-started", shared: false, interviewPrep: false },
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

/** A pitch or a vote doesn't save by itself, so a week that has one says so. */
export const WithProjectPitches: Story = {
  args: { week: { ...meta.args.week, items: [...meta.args.week.items, { slug: "project-pitches", title: "Pitch or vote for a project", kind: "PITCH", quiz: false, progress: "not-started", shared: false, interviewPrep: false, closes: { pitches: new Date("2027-02-05T22:00:00Z"), votes: new Date("2027-02-07T22:00:00Z") } }] }, now: new Date("2027-02-03T15:00:00Z") },
  render: (args) => (
    <>
      <HowItSaves items={args.week.items} />
      <WeekItems {...args} />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Your work saves as you go, apart from a project pitch or vote\. Those you save yourself\.$/)).toBeVisible();
    await expect(within(canvasElement).getByText("Pitches close Friday at 5:00 PM. Votes close Sunday at 5:00 PM.")).toBeVisible();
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

/** Someone on interview prep who hasn't turned in Part 1. Nothing here says what Part 2 is. */
export const PartTwoNotOpen: Story = {
  args: {
    week: {
      week: 2,
      due: new Date("2027-02-12T20:00:00Z"),
      current: true,
      items: [{ slug: "sort-the-shelf", title: "Sort the shelf", kind: "REPO", quiz: false, progress: "not-started", shared: false, interviewPrep: true }],
      waiting: [{ week: 1, slug: "tidy-notes", title: "Notes that go missing" }],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Small task, interview prep")).toBeVisible();
    await expect(canvas.getByText("Not open yet")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Notes that go missing" })).toHaveAttribute("href", "/homework/week/1/tidy-notes");
  },
};
