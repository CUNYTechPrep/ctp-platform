import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight } from "lucide-react";
import { expect, fn, userEvent, within } from "storybook/test";

import { BarDue, PageTitle, ThinBar, TopBar, type BarLine } from "@/components/ctp/top-bar";
import { Button } from "@/components/ui/button";

const WEEK: BarLine = {
  label: "What's left in Week 5",
  steps: [
    { text: "Coding", is: "done", href: "/homework/week/5/closest-room" },
    { text: "Design", is: "here", href: "/homework/week/5/report-a-place" },
    { text: "Weekly entry", is: "ahead", href: "/homework/week/5/entry" },
    { text: "Class", is: "ahead", href: "/class-docs/5" },
  ],
};

const meta = {
  title: "CTP/TopBar",
  component: TopBar,
  args: {
    line: WEEK,
    facts: <><span>Week 5 of 13</span><BarDue>Fri at 3:00 PM</BarDue></>,
    title: "Two things left before Friday's class.",
    lead: { word: "Next", text: "Report a wrong place, the design problem." },
    note: "You started it yesterday. It's saved.",
    actions: <Button size="lg">Keep going <ArrowRight aria-hidden="true" /></Button>,
  },
} satisfies Meta<typeof TopBar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Two things left before Friday's class.");
    const line = within(canvas.getByRole("navigation", { name: "What's left in Week 5" }));
    await expect(line.getByRole("link", { current: "step" })).toHaveAccessibleName("Design");
    // The dots are decoration, so the words say it too.
    await expect(line.getByRole("link", { name: "Coding (done)" })).toBeVisible();
    await expect(line.getByRole("link", { name: "Weekly entry (coming up)" })).toBeVisible();
  },
};

/** Without steps there's no line. The name of the page is in its place. */
export const NoSteps: Story = {
  args: {
    line: undefined,
    name: "Web dev staff",
    facts: <><span>Spring 2027</span><span>Week 5 of 13</span></>,
    title: "Three things need someone on staff.",
    lead: { word: "First", text: "Two fellows have no team." },
    note: undefined,
    actions: <Button size="lg">Place them</Button>,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
  },
};

const pick = fn();
/** A question for a team, one at a time. The steps are on the same page, and a triangle says that something is in the way. */
export const InTheWay: Story = {
  args: {
    line: {
      label: "Plan Sprint 2",
      steps: [
        { text: "Retro", is: "done", onPick: pick },
        { text: "Goal", is: "done", onPick: pick },
        { text: "Refine", is: "done", onPick: pick },
        { text: "Pick", is: "here", onPick: pick },
        { text: "Check", is: "ahead" },
      ],
    },
    facts: <><Button size="sm" variant="outline">Fatima leads</Button><BarDue>4 of 25 minutes left</BarDue><Button size="sm" variant="outline">Guide: Full</Button></>,
    title: "That is 1 too many for Ben. Who has room?",
    lead: { word: "Why", text: "When one person has too much, everyone who waits for them waits too." },
    note: "Card 8 of 8. Press a place that fits, or drag the card there.",
    trouble: true,
    actions: <><Button size="lg" variant="outline">Back to Backlog</Button><Button size="lg" variant="outline">Leave it with Ben</Button></>,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    pick.mockClear();
    canvas.getByRole("button", { name: "Goal (done)" }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(pick).toHaveBeenCalledOnce();
    // A step that can't be opened yet isn't a button.
    await expect(canvas.queryByRole("button", { name: /Check/ })).toBeNull();
  },
};

/** One row, for a step that people work in. The page has its own title under it. */
export const Thin: Story = {
  render: () => (
    <>
      <ThinBar line={{ label: "Homework of Week 5", steps: WEEK.steps.slice(0, 3) }} facts={<BarDue>Due Fri at 3:00 PM</BarDue>} actions={<Button size="sm">Turn it in</Button>} />
      <PageTitle over="Week 5, design" title="Report a wrong place" about="Draw the parts, and say what goes between them." />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { level: 1 })).toHaveTextContent("Report a wrong place");
  },
};

/** On a phone the line is short, and the words under it say which step it is. */
export const OnAPhone: Story = {
  tags: ["!design-system"],
  globals: { viewport: { value: "mobile1" } },
};

/** From edge to edge, without making the page scroll sideways. */
export const OnAPage: Story = {
  tags: ["!design-system"],
  render: (args) => <main id="main"><TopBar {...args} /><p>The page.</p></main>,
  play: async () => {
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
