import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { StackedDays, type Day, type Part } from "@/components/ctp/stacked-days";

const parts: Part[] = [
  { id: "mentors", name: "Mentors" },
  { id: "fellows", name: "Fellows" },
  { id: "guests", name: "Guests" },
];
const visits: Day[] = [
  { day: "2027-03-01", values: { mentors: 12, fellows: 48, guests: 5 } },
  { day: "2027-03-02", values: { mentors: 9, fellows: 61 } },
  { day: "2027-03-03", values: {} },
  { day: "2027-03-04", values: { mentors: 21, fellows: 74, guests: 32 } },
  { day: "2027-03-05", values: { mentors: 15, fellows: 39, guests: 14 } },
];

const meta = { title: "CTP/StackedDays", component: StackedDays, args: { parts, days: visits } } satisfies Meta<typeof StackedDays>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The table has every number that the picture has. */
export const Default: Story = {
  parameters: { about: "Point at a day for its numbers, or open the table." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Mentors", "Fellows", "Guests"]);
    await userEvent.click(canvas.getByText("Show each day as a table"));
    await expect(canvas.getAllByRole("row").map((row) => [...row.children].map(({ textContent }) => textContent).join(" "))).toEqual(["Day Mentors Fellows Guests Total", "Mar 5 15 39 14 68", "Mar 4 21 74 32 127", "Mar 2 9 61 0 70", "Mar 1 12 48 5 65"]);
  },
};

/** A mark says that something changed on a day. Its words are in the table too. */
export const WithAMark: Story = {
  args: { markName: "Moved to a bigger room", days: visits.map((each) => (each.day === "2027-03-04" ? { ...each, mark: "Room 12 → Room 40" } : each)) },
  parameters: { about: "A small diamond under the day." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Show each day as a table"));
    await expect(canvas.getByRole("cell", { name: "Room 12 → Room 40" })).toBeVisible();
    await expect(canvas.getByRole("columnheader", { name: "Moved to a bigger room" })).toBeVisible();
  },
};

/** A part keeps its color when another one has nothing. */
export const OnePartMissing: Story = {
  args: { days: visits.map(({ day, values }) => ({ day, values: { fellows: values.fellows, guests: values.guests } })) },
  parameters: { about: "No mentors came. Fellows and guests keep their colors." },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Fellows", "Guests"]);
  },
};

export const NothingYet: Story = { args: { days: visits.map(({ day }) => ({ day, values: {} })) } };
