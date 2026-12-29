import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ladderSteps, roleStops } from "@/lib/badges/badges";

import { LevelLadder, RoleLine } from "./level-ladder";

const meta = { title: "Advancement/LevelLadder", component: LevelLadder, parameters: { layout: "padded" } } satisfies Meta<typeof LevelLadder>;

export default meta;
type Story = StoryObj<typeof meta>;

const words = (list: HTMLElement) => within(list).getAllByRole("listitem").map((stop) => [...stop.querySelectorAll("p, a")].map(({ textContent }) => textContent));

/** Every stop says what the level means and where the fellow stands. The next one links to what it asks for. */
export const AtTheSecondLevel: Story = {
  args: { steps: ladderSteps(2), asks: "#what-levels-ask" },
  play: async ({ canvasElement }) => {
    const levels = within(canvasElement).getByRole("list", { name: "Levels" });
    await expect(words(levels)).toEqual([
      ["FE1, Building Foundations", "Reached", "Where everyone starts"],
      ["FE2, Contributing", "You're here", "You ship working features with some help"],
      ["FE3, Independent", "Next stop", "You own features start to finish", "What FE3 asks for"],
      ["FE4, Force Multiplier", "Later", "You make your team better"],
    ]);
    await expect(within(levels).getAllByRole("listitem")[1]).toHaveAttribute("aria-current", "step");
  },
};

/** What staff wrote about how they get there is at the end of the line. */
export const WithANorthStar: Story = {
  args: { steps: ladderSteps(2), asks: "#what-levels-ask", northStar: "Start a review that your whole team uses, and hand it to someone else by the demo." },
  play: async ({ canvasElement }) => {
    const last = within(canvasElement).getAllByRole("listitem").at(-1)!;
    await expect(within(last).getByText("Your North Star")).toBeVisible();
    await expect(within(last).queryByText("You make your team better")).toBeNull();
  },
};

export const OnAPhone: Story = { args: { steps: ladderSteps(3), asks: "#what-levels-ask" }, globals: { viewport: { value: "mobile1" } } };

/** A line of their own, filled in once someone gave the badge. */
export const Roles: Story = {
  args: { steps: [] },
  render: () => <RoleLine stops={roleStops([{ kind: "TPM", label: "TPM", picture: "/badges/tpm.webp", shown: true }], [{ role: "TPM", is: "met" }, { role: "DEVOPS", is: "met" }, { role: "SECURITY", is: "not met" }])} />,
  play: async ({ canvasElement }) => {
    const roles = within(canvasElement).getByRole("list", { name: "Role badges" });
    await expect(words(roles)).toEqual([["TPM", "You have it"], ["DevOps", "Requirements met", "Your instructors or CTP staff give it"], ["Security", "Not yet"], ["Platform", "Not yet"]]);
    await expect(within(roles).getAllByRole("listitem").some((stop) => stop.hasAttribute("aria-current"))).toBe(false);
  },
};
