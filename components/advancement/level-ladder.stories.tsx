import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { ladderSteps } from "@/lib/badges/badges";

import { LevelLadder } from "./level-ladder";

const meta = { title: "Advancement/LevelLadder", component: LevelLadder, parameters: { layout: "padded" } } satisfies Meta<typeof LevelLadder>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every level says what it means, the fellow's own too. */
export const AtTheSecondLevel: Story = {
  args: { steps: ladderSteps(2) },
  play: async ({ canvasElement }) => {
    const levels = within(canvasElement).getAllByRole("listitem");
    await expect(levels.map((level) => [...level.querySelectorAll("p")].map(({ textContent }) => textContent))).toEqual([
      ["FE1, Building Foundations", "Where everyone starts"],
      ["FE2, Contributing", "You ship working features with some help", "You're here"],
      ["FE3, Independent", "You own features start to finish"],
      ["FE4, Force Multiplier", "You make your team better"],
    ]);
    await expect(levels[1]).toHaveAttribute("aria-current", "step");
  },
};
