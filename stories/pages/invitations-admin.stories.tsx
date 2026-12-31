import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { InviteView } from "../../app/admin/invitations/invite-view";
import { SentView } from "../../app/admin/invitations/sent/sent-view";
import type { EmailableInvitation, InvitationView } from "../../lib/invitations/service";
import { NO_EXTRAS } from "../../lib/invitations/extras";
import { EVERY_STAFF_ACCESS, type Who } from "../../lib/permissions";
import { ROLES } from "../../lib/roles";

const actor: Who = { roles: ["STAFF"], ...EVERY_STAFF_ACCESS };
const post = createFetchStub(() => jsonResponse({ ok: true }));

const base = {
  cohort: null,
  organization: null,
  acceptedAt: null,
  revokedAt: null,
  createdAt: new Date("2026-12-01T10:00:00Z"),
  invitedBy: "Carlos Benitez",
  extras: NO_EXTRAS,
};

const rows: InvitationView[] = [
  { ...base, id: "inv-1", email: "ada@example.org", githubLogin: null, role: "FELLOW", status: "pending", works: true, cohort: { name: "C12", slug: "c12" }, expiresAt: new Date("2027-01-15T00:00:00Z") },
  { ...base, id: "inv-2", email: null, githubLogin: "octocat", role: "MENTOR", status: "accepted", works: true, acceptedAt: new Date("2026-12-03T00:00:00Z"), expiresAt: new Date("2026-12-20T00:00:00Z") },
  { ...base, id: "inv-3", email: "lena@partner.example", githubLogin: null, role: "EPL_PARTNER", status: "revoked", works: true, revokedAt: new Date("2026-12-05T00:00:00Z"), organization: { name: "Partner Co" }, expiresAt: new Date("2027-01-01T00:00:00Z") },
  { ...base, id: "inv-4", email: "alum@example.org", githubLogin: null, role: "ALUMNI", status: "expired", works: true, expiresAt: new Date("2026-12-10T00:00:00Z") },
];

const emailable: EmailableInvitation[] = [{ id: "inv-1", email: "ada@example.org", role: "FELLOW", emailedAt: null }];

const list = { total: rows.length, page: 1, rows };

const meta = { title: "Pages/Admin invitations", parameters: { pathname: "/admin/invitations" }, beforeEach: post.install } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Invite: Story = {
  render: () => <InviteView emailable={emailable} gives={ROLES} actor={actor} options={{ cohorts: [{ id: "c1", name: "C12" }], organizations: [{ id: "o1", name: "Partner Co" }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Create an invitation")).toBeVisible();
    await expect(canvas.getByRole("checkbox", { name: "ada@example.org" })).not.toBeChecked();
    await expect(canvas.getByRole("link", { name: "People" })).toHaveAttribute("href", "/admin/people");
    await userEvent.click(canvas.getByRole("tab", { name: "From a CSV file" }));
    await expect(canvas.getByLabelText("CSV file")).toBeVisible();
  },
};

export const AllInvitations: Story = {
  render: () => <SentView status={undefined} list={list} pageCount={1} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("4 invitations")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Invite people" })).toHaveAttribute("href", "/admin/invitations");
    // Only pending invitations can be revoked.
    await expect(canvas.getAllByRole("button", { name: /^Revoke invitation for/ })).toHaveLength(1);
    await expect(canvas.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "Revoked" })).toHaveAttribute("href", "/admin/invitations/sent?status=revoked");
  },
};

export const FilteredToRevoked: Story = {
  render: () => <SentView status="revoked" list={{ total: 1, page: 1, rows: [rows[2]] }} pageCount={1} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Revoked" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.queryByRole("button", { name: /^Revoke invitation for/ })).toBeNull();
  },
};

/** Whoever sent it isn't on staff anymore, for example. */
export const SenderCantGiveTheRole: Story = {
  render: () => <SentView status="pending" list={{ total: 1, page: 1, rows: [{ ...rows[0]!, works: false }] }} pageCount={1} actor={actor} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Revoke it and invite them again/)).toBeVisible();
  },
};

export const FilteredEmpty: Story = {
  render: () => <SentView status="expired" list={{ total: 0, page: 1, rows: [] }} pageCount={1} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No invitations match this filter.")).toBeVisible();
  },
};

/** What an open invitation for someone on staff gives can change until they accept it. */
export const ChangeWhatItGives: Story = {
  render: () => <SentView status="pending" list={{ total: 1, page: 1, rows: [{ ...rows[0]!, email: "sam@example.org", role: "STAFF", cohort: null, extras: { ...NO_EXTRAS, staffRoles: ["PROGRAM"] } }] }} pageCount={1} actor={actor} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Program staff")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Change what the invitation for sam@example.org gives" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Web dev staff" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(post.spy).toHaveBeenCalledTimes(1));
    const [url, init] = post.spy.mock.calls[0] as unknown as [string, RequestInit];
    await expect(url).toBe("/api/admin/invitations/inv-1/grant");
    await expect(JSON.parse(String(init.body))).toEqual({ from: { ...NO_EXTRAS, staffRoles: ["PROGRAM"] }, to: { ...NO_EXTRAS, staffRoles: ["PROGRAM", "WEB_DEV"] } });
  },
};
