import type { Meta, StoryObj } from "@storybook/react-vite";

import { RoleBadge } from "@/components/ctp/role-badge";
import { ROLES } from "@/lib/roles";

const meta = {
  title: "CTP/RoleBadge",
  component: RoleBadge,
  args: { role: "FELLOW" },
} satisfies Meta<typeof RoleBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fellow: Story = {};

export const AllRoles: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {ROLES.map((role) => (
        <RoleBadge key={role} role={role} />
      ))}
    </div>
  ),
};
