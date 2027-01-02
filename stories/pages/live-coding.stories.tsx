import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { LiveCodingView } from "../../app/teaching/live-coding/live-coding-view";
import type { LiveIssue } from "../../lib/team-plan/live-list";

const issue = (number: number, title: string, team: string, is: LiveIssue["is"], week: number, day: number): LiveIssue => ({ number, title, url: `https://github.com/example-night-owls/study-map/issues/${number}`, team, week, due: new Date(Date.UTC(2027, 2, day, 20)), is });
const friday = {
  id: "friday", name: "Friday 3:00 PM", semester: "C12, Spring",
  issues: [issue(12, "Search by campus", "Night Owls", "next", 6, 12), issue(31, "Save a favorite spot, also without an account", "Day Larks", "next", 6, 12), issue(33, "Offline map", "Night Owls", "later", 7, 19), issue(8, "Sign-in errors", "Badge Makers", "not done", 5, 5), issue(4, "Quiet hours filter", "Night Owls", "done", 4, -2)],
};

const meta = { title: "Pages/Live coding", component: LiveCodingView, parameters: { layout: "padded" }, args: { classes: [friday, { id: "tuesday", name: "Tuesday 6:30 PM", semester: "C12, Spring", issues: [] }] } } satisfies Meta<typeof LiveCodingView>;
export default meta;
type Story = StoryObj<typeof meta>;

/** One list for each class, the next one on top. What's done is folded. */
export const TwoClasses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = within(canvas.getByRole("table", { name: "For you to code in Friday 3:00 PM" }));
    await expect(open.getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual(["Search by campus #12Night OwlsFri, Mar 12Next class", "Save a favorite spot, also without an account #31Day LarksFri, Mar 12Next class", "Offline map #33Night OwlsFri, Mar 19Later", "Sign-in errors #8Badge MakersFri, Mar 5Not done"]);
    await expect(open.getByRole("link", { name: /^Search by campus/ })).toHaveAttribute("href", "https://github.com/example-night-owls/study-map/issues/12");
    await expect(canvas.getByText("No team gave you anything yet.")).toBeVisible();
    await userEvent.click(canvas.getByText(/^Show the one that's done/));
    await expect(canvas.getByRole("table", { name: "Done in Friday 3:00 PM" })).toBeVisible();
  },
};

/** An instructor whose sections aren't there yet. */
export const NoClassYet: Story = { tags: ["!design-system"], args: { classes: [] } };
