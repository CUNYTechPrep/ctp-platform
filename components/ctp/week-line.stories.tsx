import type { Meta, StoryObj } from "@storybook/react-vite";
import { page } from "vitest/browser";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { WeekLine, type WeekStop } from "@/components/ctp/week-line";

const DATES = ["Feb 5", "Feb 12", "Feb 19", "Mar 12", "Mar 19", "Mar 26", "Apr 2", "Apr 9", "Apr 16", "Apr 23", "Apr 30", "May 7", "May 14"];
const line = (here: number | null): WeekStop[] => DATES.map((date, at) => ({ week: at + 1, href: `#week-${at + 1}`, date, is: here === null || at + 1 > here ? "coming" : at + 1 === here ? "here" : "past", breakAfter: at === 2 ? "2 weeks off" : null }));

const meta = { title: "CTP/WeekLine", component: WeekLine, args: { stops: line(3), opened: 3 } } satisfies Meta<typeof WeekLine>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Each stop says in words where it stands, and the shape is another one too.
    await expect(canvas.getByRole("link", { name: /Week 2.*Done/ })).toHaveAttribute("href", "#week-2");
    await expect(canvas.getByRole("link", { name: /Week 3.*You are here/ })).toHaveAttribute("aria-current", "step");
    await expect(canvas.getByRole("link", { name: /Week 4.*Coming up/ })).not.toHaveAttribute("aria-current");
    const width = (is: string) => canvasElement.querySelector(`[data-is="${is}"]`)!.getBoundingClientRect().width;
    await expect(width("here")).toBeGreaterThan(width("past"));
    await expect(canvasElement.querySelectorAll('[data-is="past"] svg')).toHaveLength(2);
    await expect(canvas.getAllByRole("listitem").map((item) => item.textContent).at(3)).toBe("2 weeks off");
    canvas.getByRole("link", { name: /Week 1 ?Feb/ }).focus();
    await userEvent.tab();
    await expect(canvas.getByRole("link", { name: /Week 2/ })).toHaveFocus();
  },
};

/** Another week is open than the one the class is in. */
export const AnotherWeekOpen: Story = { args: { opened: 5 } };

/** Before the first class nobody is on the line yet. */
export const NotStarted: Story = {
  args: { stops: line(null), opened: 1 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText("You are here")).toBeNull();
  },
};

/** A week without a date, and one that's a draft. */
export const WithDrafts: Story = { args: { stops: [...line(3).slice(0, 4).map((stop) => (stop.week === 4 ? { ...stop, mark: "Draft" } : stop)), { week: 5, href: "#week-5", date: null, is: "coming", mark: "Draft" }] } };

/** For a projector. */
export const Large: Story = { args: { large: true } };

/** On a phone the line goes on in the next row. */
export const OnAPhone: Story = {
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const { innerWidth, innerHeight } = window;
    try {
      await page.viewport(390, 800);
      await waitFor(() => expect(window.innerWidth).toBe(390));
      await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
      const rows = new Set(within(canvasElement).getAllByRole("link").map((stop) => Math.round(stop.getBoundingClientRect().top)));
      await expect(rows.size).toBeGreaterThan(1);
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  },
};
