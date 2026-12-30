import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { RoleBadgeView } from "@/app/me/team/roles/[role]/role-badge-view";
import { RoleHelp } from "@/components/team-plan/role-helper";
import type { DashboardPages } from "@/lib/dashboard/pages";
import type { RoleHelper } from "@/lib/team-badges/role-helpers";
import type { RolePage } from "@/lib/team-badges/role-badges";
import { notCounted, ROLE_GOALS, type MainDay } from "@/lib/team-badges/role-checks";

const meta = { title: "Pages/TeamGoals", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const team = { publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11", pages, current: "/me/team" as const };
const repo = "https://github.com/example-night-owls/study-map";
const owls: RolePage["teams"][number] = { id: "owls", name: "Night Owls", sprint: { sprint: 2, weeks: [5, 6], is: "now" }, holder: "Maya Okafor", yours: true, not: null, progress: null, helper: null, before: [] };
const march = (day: number, hour = 15) => new Date(Date.UTC(2027, 2, day, hour));
const builds = [{ workflow: "Tests", passed: true, at: 9 }, { workflow: "CodeQL", passed: true, at: 9 }, { workflow: "Tests", passed: false, at: 8 }].map(({ at, ...build }, index) => ({ ...build, at: march(at), url: `${repo}/actions/runs/${index}` }));
const devOps: RoleHelper = { role: "DEVOPS", url: repo, main: "red", since: march(1), latest: builds, red: [{ workflow: "Deploy", url: `${repo}/actions/runs/9`, from: march(10), fixed: null, own: true }, { workflow: "Tests", url: `${repo}/actions/runs/5`, from: march(3, 15), fixed: march(3, 18), own: false }] };
const waiting = [{ number: 31, title: "Sessions end on every device", url: `${repo}/pull/31`, waits: "no review yet", own: true }, { number: 28, title: "A date in the events table", url: `${repo}/pull/28`, waits: "reviewed, and not approved yet", own: false }];
const days: MainDay[] = (["green", "green", "fixed", "green", "green", "green", "green", "red now", "ahead", "ahead"] as const).map((is, at) => ({ day: `2027-03-${String([1, 2, 3, 4, 5, 8, 9, 10, 11, 12][at]).padStart(2, "0")}`, is }));

export const Tpm: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "TPM", name: "TPM", has: false, teams: [{ ...owls, progress: { link: { text: "Open your team's repo on GitHub", href: repo }, checks: [{ goal: "Your team finishes its Week 5 milestone", now: "3 of 3 features done.", is: "done" }, { goal: "Your team finishes its Week 6 milestone", now: "2 of 3 features done. It's due by class on Friday, March 12 at 3:00 PM.", is: "so far" }] } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your team picked you for Sprint 2, Weeks 5 and 6. Hold these until it ends, and you've met what the badge asks for.")).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "How you earn it" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Your team finishes its Week 5 milestone3 of 3 features done.Done", "Your team finishes its Week 6 milestone2 of 3 features done. It's due by class on Friday, March 12 at 3:00 PM.So far, so good"]);
    await expect(canvas.getByRole("link", { name: "TPM" })).toHaveAttribute("aria-current", "page");
  },
};

/** Main is red today, which can still be fixed. */
export const DevOps: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "DEVOPS", name: "DevOps", has: true, teams: [{ ...owls, helper: devOps, before: [{ sprint: 1, is: "met", given: true }], progress: { days, link: { text: "See the builds on GitHub", href: `${repo}/actions` }, checks: [{ goal: "Main is green at the end of every weekday", now: "7 of 7 days so far, 3 to go.", is: "open" }, { goal: "A red build gets fixed the same day", now: "Main is red now. Fix it today, and it counts as fixed.", is: "open" }] } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Mar 3").closest("li")).toHaveTextContent("Mar 3Fixed");
    await expect(canvas.getByText("Mar 10").closest("li")).toHaveTextContent("Mar 10Red now");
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
    await expect(canvas.queryByRole("list", { name: "How you earn it" })).toBeNull();
    await expect(canvas.getByText("Each week ends with no open alerts")).toBeVisible();
    await expect(canvas.getByText("The oldest is from March 2.")).toBeVisible();
  },
};

export const Platform: Story = {
  render: () => (
    <RoleBadgeView
      frame={team}
      page={{ role: "PLATFORM", name: "Platform", has: false, teams: [{ ...owls, helper: { role: "PLATFORM", url: repo, since: march(1), open: waiting, merged: [{ number: 25, title: "One place for dates", url: `${repo}/pull/25`, at: march(5) }] }, progress: { link: { text: "See the pull requests on GitHub", href: `${repo}/pulls` }, checks: [{ goal: ROLE_GOALS.PLATFORM.goals[0]!, now: "You reviewed 3. 1 is waiting for you.", is: "open" }, { goal: ROLE_GOALS.PLATFORM.goals[1]!, now: "Nothing was reverted.", is: "so far" }] } }] }}
    />
  ),
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole("list", { name: "How you earn it" });
    await expect(within(list).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["You review your team's pull requests that touch shared code, before they mergeYou reviewed 3. 1 is waiting for you.Still open", "Nothing you approved gets revertedNothing was reverted.So far, so good"]);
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
      <RoleHelp helper={{ role: "PLATFORM", url: repo, since: march(1), open: [{ ...waiting[0]!, title: `Rename ${"useTheSameDateEverywhere".repeat(4)}` }], merged: [] }} />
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
