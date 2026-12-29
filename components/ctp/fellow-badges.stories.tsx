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
    await expect(items).toHaveLength(3);
    for (const [index, label, alt, about] of [
      [0, "FE3", "Fellow Engineer 3 badge", "Level 3 of 4 on the Fellow Engineer ladder. CTP staff give it."],
      [1, "TPM", "TPM badge", "For the TPM role on a team, from its work on GitHub or from CTP staff."],
      [2, "Security", "Security badge", "For the Security role on a team, from its work on GitHub or from CTP staff."],
    ] as const) {
      const item = within(items[index]!);
      await expect(item.getByText(label)).toBeVisible();
      await expect(item.getByRole("img", { name: alt })).toHaveAccessibleDescription(about);
    }
  },
};

export const Small: Story = { args: { badges: badgesForStaff({ level: 4, roles: [...ROLE_BADGES] }), size: "small" } };
