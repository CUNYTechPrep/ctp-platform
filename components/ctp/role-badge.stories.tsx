import type { Meta, StoryObj } from "@storybook/react-vite";

import { RoleBadge, RoleBadges } from "@/components/ctp/role-badge";
import { ROLES } from "@/lib/roles";

const meta = {
  title: "CTP/RoleBadge",
  component: RoleBadge,
  args: { role: "FELLOW" },
} satisfies Meta<typeof RoleBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fellow: Story = {};

/** Every role that comes with an account. */
export const AllRoles: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      {ROLES.map((role) => (
        <RoleBadge key={role} role={role} />
      ))}
    </div>
  ),
};

/** The database still has two roles without an account, and they have no colour of their own. */
export const NoRoleYet: Story = { render: () => <RoleBadges roles={[]} /> };

/** What a person with more than one role has next to their name. */
export const SeveralRoles: Story = { render: () => <RoleBadges roles={["STAFF", "ALUMNI", "MENTOR"]} /> };
