import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";

import { InvitationsView } from "../../app/admin/invitations/invitations-view";
import type { EmailableInvitation, InvitationView } from "../../lib/invitations/service";

const base = {
  cohort: null,
  organization: null,
  acceptedAt: null,
  revokedAt: null,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  invitedBy: "Carlos Benitez",
};

const rows: InvitationView[] = [
  { ...base, id: "inv-1", email: "ada@example.org", githubLogin: null, role: "FELLOW", status: "pending", works: true, cohort: { name: "Spring 2027 cohort", slug: "spring-2027" }, expiresAt: new Date("2027-01-15T00:00:00Z") },
  { ...base, id: "inv-2", email: null, githubLogin: "octocat", role: "MENTOR", status: "accepted", works: true, acceptedAt: new Date("2026-12-03T00:00:00Z"), expiresAt: new Date("2026-12-20T00:00:00Z") },
  { ...base, id: "inv-3", email: "lena@partner.example", githubLogin: null, role: "EPL_PARTNER", status: "revoked", works: true, revokedAt: new Date("2026-12-05T00:00:00Z"), organization: { name: "Partner Co" }, expiresAt: new Date("2027-01-01T00:00:00Z") },
  { ...base, id: "inv-4", email: "alum@example.org", githubLogin: null, role: "ALUMNI", status: "expired", works: true, expiresAt: new Date("2026-12-10T00:00:00Z") },
];

const emailable: EmailableInvitation[] = [{ id: "inv-1", email: "ada@example.org", role: "FELLOW", emailedAt: null }];

const meta = {
  title: "Pages/Admin invitations",
  component: InvitationsView,
  args: {
    status: undefined,
    list: { total: rows.length, page: 1, rows },
    pageCount: 1,
    emailable,
    options: {
      cohorts: [{ id: "c1", name: "Spring 2027 cohort" }],
      organizations: [{ id: "o1", name: "Partner Co" }],
    },
  },
  parameters: { pathname: "/admin/invitations" },
} satisfies Meta<typeof InvitationsView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllInvitations: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Create an invitation")).toBeVisible();
    await expect(canvas.getByText("4 invitations")).toBeVisible();
    // Only pending invitations can be revoked.
    await expect(canvas.getAllByRole("button", { name: /^Revoke invitation for/ })).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("checkbox", { name: "ada@example.org" })).not.toBeChecked();
    await userEvent.click(canvas.getByRole("tab", { name: "From a CSV file" }));
    await expect(canvas.getByLabelText("CSV file")).toBeVisible();
  },
};

export const FilteredToRevoked: Story = {
  args: {
    status: "revoked",
    list: { total: 1, page: 1, rows: [rows[2]] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Revoked" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.queryByRole("button", { name: /^Revoke invitation for/ })).toBeNull();
  },
};

/** Whoever sent it isn't on staff anymore, for example. */
export const SenderCantGiveTheRole: Story = {
  args: { status: "pending", list: { total: 1, page: 1, rows: [{ ...rows[0]!, works: false }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Revoke it and invite them again/)).toBeVisible();
  },
};

export const FilteredEmpty: Story = {
  args: {
    status: "expired",
    list: { total: 0, page: 1, rows: [] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No invitations match this filter.")).toBeVisible();
  },
};
