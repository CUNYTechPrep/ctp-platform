import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { SwitchLink, SwitchStatus } from "@/components/ctp/switch-link";
import { WeekLine, weekSays, type WeekStop } from "@/components/ctp/week-line";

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
    await expect(canvas.getByRole("link", { name: /Week 3.*You are here/ })).toHaveAttribute("aria-current", "page");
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

/** The week that's opened is read out by its name alone, from its stop and from a link next to the line. */
export const ReadOut: Story = {
  tags: ["!design-system"],
  render: function Weeks() {
    const [week, setWeek] = useState(3);
    const open = (event: { target: EventTarget; preventDefault: () => void }) => {
      event.preventDefault();
      const href = (event.target as Element).closest("a")?.getAttribute("href");
      if (href) setWeek(Number(href.replace("#week-", "")));
    };
    return (
      <div id="main" onClick={open}>
        <WeekLine stops={line(3)} opened={week} />
        <SwitchLink href={`#week-${week + 1}`} says={weekSays(week + 1)}>
          Next
        </SwitchLink>
        <SwitchStatus />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: /Week 5/ }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent(/^Week 5 is shown\.$/));
    await userEvent.click(canvas.getByRole("link", { name: "Next" }));
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent(/^Week 6 is shown\.$/));
    await expect(canvas.getByRole("link", { name: "Next" })).toHaveFocus();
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

/** As wide as a phone, the line goes on in the next row. */
export const OnAPhone: Story = {
  decorators: [
    (Story) => (
      <div className="w-[358px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByRole("navigation", { name: "Weeks" });
    await expect(line.scrollWidth).toBeLessThanOrEqual(358);
    const rows = new Set(within(line).getAllByRole("link").map((stop) => Math.round(stop.getBoundingClientRect().top)));
    await expect(rows.size).toBeGreaterThan(1);
  },
};
