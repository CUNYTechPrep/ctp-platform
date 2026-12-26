import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { badgesForStaff, ROLE_BADGES } from "@/lib/badges/badges";

import { FellowBadges } from "./fellow-badges";

const meta = {
  title: "CTP/FellowBadges",
  component: FellowBadges,
  args: { badges: badgesForStaff({ level: 3, roles: ["TPM", "SECURITY"] }) },
} satisfies Meta<typeof FellowBadges>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LevelAndRoles: Story = {
  play: async ({ canvasElement }) => {
    const items = within(within(canvasElement).getByRole("list", { name: "Badges" })).getAllByRole("listitem");
    await expect(items.map((item) => item.textContent)).toEqual(["FE3", "TPM", "Security"]);
  },
};

export const Small: Story = { args: { badges: badgesForStaff({ level: 4, roles: [...ROLE_BADGES] }), size: "small" } };

/** What the owner sees of one they don't show. */
export const Hidden: Story = { args: { badges: badgesForStaff({ level: 2, roles: ["DEVOPS"] }).map((badge) => ({ ...badge, shown: badge.kind === "LEVEL" })) } };
