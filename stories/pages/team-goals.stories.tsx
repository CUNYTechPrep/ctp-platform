import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { RoleBadgeView } from "@/app/me/sprint/roles/[role]/role-badge-view";
import { RoleHelp } from "@/components/team-plan/role-helper";
import type { DashboardPages } from "@/lib/dashboard/pages";
import type { RoleHelper } from "@/lib/team-badges/role-helpers";
import type { RolePage } from "@/lib/team-badges/role-badges";
import { notCounted, type RoleCheck } from "@/lib/team-badges/role-checks";

const meta = { title: "Pages/TeamGoals", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const team = { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/sprint" as const };
const repo = "https://github.com/example-night-owls/study-map";
const owls: RolePage["teams"][number] = { id: "owls", name: "Night Owls", sprint: { sprint: 2, weeks: [5, 6], is: "now" }, holder: "Maya Okafor", yours: true, not: null, progress: null, helper: null, before: [] };
const march = (day: number, hour = 15) => new Date(Date.UTC(2027, 2, day, hour));
const builds = [{ workflow: "Tests", passed: true, at: 9 }, { workflow: "CodeQL", passed: true, at: 9 }, { workflow: "Tests", passed: false, at: 8 }].map(({ at, ...build }, index) => ({ ...build, at: march(at), url: `${repo}/actions/runs/${index}` }));
const devOps: RoleHelper = { role: "DEVOPS", url: repo, main: "red", nextClass: march(12, 20), since: march(1), latest: builds, red: [{ workflow: "Deploy", url: `${repo}/actions/runs/9`, from: march(10), fixed: null, own: true }, { workflow: "Tests", url: `${repo}/actions/runs/5`, from: march(3, 15), fixed: march(3, 18), own: false }] };
const waiting = [{ number: 31, title: "Sessions end on every device", url: `${repo}/pull/31`, waits: "no review yet", own: true }, { number: 28, title: "A date in the events table", url: `${repo}/pull/28`, waits: "reviewed, and not approved yet", own: false }];

export const Tpm: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "TPM", name: "TPM", has: false, teams: [{ ...owls, progress: { good: "good", link: { text: "Open your team's repo on GitHub", href: repo }, checks: [{ goal: "Your team finishes its Week 5 milestone", now: "3 of 3 features done.", is: "done" }, { goal: "Your team finishes its Week 6 milestone", now: "2 of 3 features done. It's due by class on Friday, March 12 at 3:00 PM.", is: "so far" }] } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your team picked you for Sprint 2, Weeks 5 and 6. One good week in it is what the badge asks for.")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Your weeks" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Your team finishes its Week 5 milestone3 of 3 features done.Done", "Your team finishes its Week 6 milestone2 of 3 features done. It's due by class on Friday, March 12 at 3:00 PM.So far, so good"]);
    await expect(canvas.getByRole("link", { name: "TPM" })).toHaveAttribute("aria-current", "page");
  },
};

/** One class went by with main red, and the next one can still be the good week. */
export const DevOps: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "DEVOPS", name: "DevOps", has: true, teams: [{ ...owls, helper: devOps, before: [{ sprint: 1, is: "met", given: true }], progress: { good: "can", link: { text: "See the builds on GitHub", href: `${repo}/actions` }, checks: [{ goal: "Main is green when your Week 5 class starts", now: "It was red.", is: "missed" }, { goal: "Main is green when your Week 6 class starts", now: "Main is red now. Get it green before class on Friday.", is: "open" }] } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You can still earn it. One good week is enough.")).toBeVisible();
    await expect(canvas.getAllByText("Main is red now. Get it green before class on Friday.")).toHaveLength(2);
    await expect(canvas.getByText("You had it before: Sprint 1, badge given.", { exact: false })).toBeVisible();
    const red = within(canvas.getByRole("list", { name: "Times main was red" }));
    await expect(red.getByText(/Still red\. From your team's pull request\./)).toBeVisible();
    await expect(red.getByText(/Fixed in 3 hours\. Not from a pull request with your team's label\./)).toBeVisible();
  },
};

/** Someone else has the role, so there's what it takes and what helps, and nothing about how it's going for them. */
export const SomebodyElses: Story = {
  render: () => <RoleBadgeView frame={team} page={{ role: "SECURITY", name: "Security", has: false, teams: [{ ...owls, holder: "Omar Haddad", yours: false, helper: { role: "SECURITY", url: repo, scan: { at: march(9), passed: true }, alerts: [{ kind: "code", open: 1, since: march(8) }, { kind: "dependencies", open: 3, since: march(2) }], pulls: null } }] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your team picked Omar Haddad for Sprint 2, Weeks 5 and 6.")).toBeVisible();
    await expect(canvas.queryByRole("list", { name: "Your weeks" })).toBeNull();
    await expect(canvas.getByText("The week ends with no open alerts")).toBeVisible();
    await expect(canvas.getByText("The oldest is from March 2.")).toBeVisible();
  },
};

const platform: RoleCheck[] = [
  { goal: "In Week 5, you review your team's shared code before it merges, and it stays merged", now: "You reviewed 3. It counts unless something you approved gets reverted before the sprint ends.", is: "so far" },
  { goal: "In Week 6, you review your team's shared code before it merges, and it stays merged", now: "1 pull request merged without your review.", is: "missed" },
];

/** The bad second week takes nothing away from the first. */
export const Platform: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "PLATFORM", name: "Platform", has: false, teams: [{ ...owls, helper: { role: "PLATFORM", url: repo, since: march(1), open: waiting, merged: [{ number: 25, title: "One place for dates", url: `${repo}/pull/25`, at: march(5) }] }, progress: { link: { text: "See the pull requests on GitHub", href: `${repo}/pulls` }, good: "holds", checks: platform } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("You have your good week, as long as nothing you approved in it gets reverted before the sprint ends.")).toBeVisible();
    await expect(within(within(canvasElement).getByRole("list", { name: "Your weeks" })).getAllByRole("listitem")).toHaveLength(2);
  },
};

/** Teams share the repo, so it says nothing of the alerts. */
export const SecurityOfASharedRepo: Story = {
  render: () => <RoleBadgeView frame={team} page={{ role: "SECURITY", name: "Security", has: false, teams: [{ ...owls, not: notCounted("SECURITY", true), helper: { role: "SECURITY", url: repo, scan: null, alerts: null, pulls: waiting } }] }} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("heading", { name: "Open alerts" })).toBeNull();
    await expect(within(canvasElement).getByText("Your team's. No review yet")).toBeVisible();
  },
};

/** One long word in a title breaks, so the page isn't wider than a phone. */
export const ALongWordOnAPhone: Story = {
  render: () => (
    <div className="w-80">
      <RoleHelp team="owls" helper={{ role: "PLATFORM", url: repo, since: march(1), open: [{ ...waiting[0]!, title: `Rename ${"useTheSameDateEverywhere".repeat(4)}` }], merged: [] }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const page = canvasElement.querySelector(".w-80")!;
    await expect(within(canvasElement).getByRole("link", { name: /^Rename/ })).toBeVisible();
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  },
};

/** The team has a repo of its own. */
export const NotCounted: Story = { render: () => <RoleBadgeView frame={team} page={{ role: "PLATFORM", name: "Platform", has: false, teams: [{ ...owls, not: notCounted("PLATFORM", false) }] }} /> };
