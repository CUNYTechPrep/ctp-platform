import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { AuditView } from "../../app/admin/audit/audit-view";
import type { AuditArea } from "../../lib/admin/audit-log";
import { toAuditEntry, type AuditNames, type AuditRow } from "../../lib/admin/audit-words";

const names: AuditNames = {
  people: new Map([["carlos", "Carlos Benitez"], ["priya", "Priya Nair"], ["maya", "Maya Chen"], ["tomas", "Tomas Reyes"]]),
  invitations: new Map(),
  items: new Map([["item", "The longest name on the list (week 1)"]]),
  sections: new Map([["tue", "Tuesday (C12)"]]),
  cohorts: new Map([["spring", "C12"]]),
  organizations: new Map(),
  keys: new Map([["0000000a", "Maya Chen"]]),
  outcomes: new Map([["asked-1", "happened"], ["asked-2", "refused"]]),
  asked: new Map([["asked-1", new Date("2026-12-26T19:59:58Z")], ["asked-2", new Date("2026-12-26T19:20:00Z")]]),
};
const key = { targetType: "router_key", targetId: "0000000a" };
const rows: Partial<AuditRow>[] = [
  { action: "router_key.paused", ...key, metadata: { routerId: "0000000a", state: "paused", asked: "asked-1" } },
  { id: "asked-1", action: "router_key.change_asked", ...key, metadata: { routerId: "0000000a", state: "paused" } },
  { id: "asked-2", action: "router_limits.change_asked", targetType: "router_limits", targetId: "all", metadata: { limits: { generate: 12, code: null } } },
  { id: "asked-3", action: "router_key.create_asked", targetId: "maya", metadata: { kind: "CODE", name: "code-0000000b", lastDay: "2027-05-15" } },
  { action: "user.roles_changed", targetId: "priya", metadata: { from: ["MENTOR"], to: ["ALUMNI", "MENTOR"], source: "admin" } },
  { action: "badge.given", targetId: "maya", metadata: { badge: "LEVEL", from: "FE1", to: "FE2" }, note: "Led two code reviews.\nThree teammates named them." },
  { actorId: "tomas", action: "excuse.approved", targetId: "maya", metadata: { itemId: "item", from: "ASKED", to: "APPROVED" } },
  { action: "invitation.created", targetType: "invitation", targetId: "invite", metadata: { role: "FELLOW", email: "someone.with.a.very.long.address.in.their.invitation@students.example.com", cohortId: "spring", expiresAt: "2027-01-09T17:00:00Z" } },
  { actorId: null, action: "section.member_added", targetType: "github_login", targetId: "ben-codes", metadata: { sectionId: "tue", role: "TA" } },
  { actorId: null, action: "badge.taken_away", targetId: "closed-account", metadata: { badge: "DEVOPS" } },
  { action: "agent.run_stopped", targetType: "agent_run", targetId: "run", metadata: { reason: "secret words", agentId: "x" } },
];
const entries = rows.map((row, index) => toAuditEntry({ id: `entry-${index}`, actorId: "carlos", action: "", targetType: "user", targetId: "", metadata: null, createdAt: new Date(Date.parse("2026-12-26T20:00:00Z") - index * 1_200_000), ...row }, names));
const nothing = { person: "", kind: null, area: "", from: "", to: "", before: "" } as const;

const areas: AuditArea[] = [
  { value: "track:WEB_DEV", label: "Web dev fellows", group: "Fellows" },
  { value: "track:DATA_SCIENCE", label: "Data science fellows", group: "Fellows" },
  { value: "cohorts", label: "All cohorts", group: "Cohorts" },
  { value: "cohort:spring", label: "C12", group: "Cohorts" },
  { value: "account:anthropic:abc", label: "anthropic:abc", group: "Model backends" },
];
const admin = { areas, area: "", all: true };

const meta = {
  title: "Pages/Admin audit log",
  component: AuditView,
  args: { page: { entries, older: "1_entry", tooMany: false, one: null, ...admin }, filters: nothing },
  parameters: { pathname: "/admin/audit" },
} satisfies Meta<typeof AuditView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Everything: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = within(canvas.getByRole("list", { name: "Changes" }));
    await expect(list.getByText("It happened")).toBeVisible();
    await expect(list.getByText("The router refused")).toBeVisible();
    await expect(list.getByText("We don't know if it happened")).toBeVisible();
    await expect(canvas.queryByText(/secret words/)).toBeNull();
    await expect(list.getByText(/Led two code reviews/)).toHaveTextContent("Note: Led two code reviews. Three teammates named them.");
    await expect(list.getAllByRole("link", { name: "Priya Nair" })[0]).toHaveAttribute("href", "/admin/audit?person=priya");
    await expect(canvas.getByRole("link", { name: "Older" })).toHaveAttribute("href", "/admin/audit?before=1_entry");
    // Nothing on the page changes the log.
    await expect(canvas.getAllByRole("button").map((button) => button.textContent)).toEqual(["Apply"]);
  },
};

export const OnePersonOnAnOlderPage: Story = {
  args: { page: { entries: entries.slice(4, 6), older: null, tooMany: false, one: "Maya Chen", ...admin }, filters: { person: "maya", kind: "badges", area: "", from: "2026-12-01", to: "2026-12-26", before: "1_entry" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Kind")).toHaveValue("badges");
    await expect(canvas.getByLabelText("From")).toHaveValue("2026-12-01");
    await expect(canvas.getByText("This is the id of Maya Chen.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Back to the newest" })).toHaveAttribute("href", "/admin/audit?person=maya&kind=badges&from=2026-12-01&to=2026-12-26");
    await expect(canvas.queryByRole("link", { name: "Older" })).toBeNull();
  },
};

/** What everyone can filter by is what they can see. */
export const ByModelAccount: Story = {
  args: { page: { entries: entries.slice(0, 2), older: "1_entry", tooMany: false, one: null, ...admin, area: "account:anthropic:abc" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("About")).toHaveValue("account:anthropic:abc");
    await expect(canvas.getByRole("group", { name: "Model backends" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Older" })).toHaveAttribute("href", "/admin/audit?area=account%3Aanthropic%3Aabc&before=1_entry");
    await expect(canvas.getByRole("link", { name: "Clear" })).toBeVisible();
  },
};

export const CohortManager: Story = {
  args: { page: { entries: entries.slice(7, 8), older: null, tooMany: false, one: null, areas: areas.slice(2, 4), area: "", all: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You see changes about cohorts\./)).toBeVisible();
    await expect(within(canvas.getByLabelText("About")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Everything you can see", "All cohorts", "C12"]);
    await expect(canvas.getByLabelText("Person")).toHaveAccessibleDescription(/^A name or a GitHub login/);
  },
};

/** With one part there's nothing to pick. */
export const WebDevStaff: Story = {
  args: { page: { entries: entries.slice(5, 7), older: null, tooMany: false, one: null, areas: areas.slice(0, 1), area: "", all: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You see changes about web dev fellows\./)).toBeVisible();
    await expect(canvas.queryByLabelText("About")).toBeNull();
  },
};

/** At phone width nothing needs a sideways scroll. */
export const OnAPhone: Story = {
  decorators: [(Story) => <div style={{ width: 320 }}><Story /></div>],
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole("list", { name: "Changes" });
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  },
};

export const NothingMatches: Story = { args: { page: { entries: [], older: null, tooMany: false, one: null, ...admin }, filters: { ...nothing, person: "zed" } } };

export const TooManyPeople: Story = { args: { page: { entries: [], older: null, tooMany: true, one: null, ...admin }, filters: { ...nothing, person: "a" } } };
