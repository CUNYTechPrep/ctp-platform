import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { OwnBadges } from "../../app/me/badges/own-badges";
import { DashboardFrame } from "../../app/me/dashboard-frame";
import { Overview, type OverviewProps } from "../../app/me/overview";
import { MovedParts } from "../../components/ctp/moved-parts";
import { PartnerNotice } from "../../components/ctp/partner-notice";
import { HelpUseSection } from "../../components/homework/help-use";
import { HomeworkFeed } from "../../components/homework/homework-feed";
import { Toaster } from "../../components/ui/sonner";
import { oldParts, type DashboardPages, type DashboardPath } from "../../lib/dashboard/pages";
import { roleCards } from "../../lib/dashboard/role-cards";
import { quotaOf } from "../../lib/homework/quota";

const save = createFetchStub(() => jsonResponse({ ok: true }));
const now = new Date("2027-02-10T20:00:00Z");
const place = (role: "FELLOW" | "INSTRUCTOR") => ({ role, sectionId: "friday", sectionName: "Friday", sectionSlug: "friday", cohortId: "spring", semesterId: "spring", track: "WEB_DEV" as const });
const viewer = (role?: "FELLOW" | "INSTRUCTOR") => ({ userId: "me", places: role ? [place(role)] : [] });

const ALL: DashboardPages = [{ url: "/me", title: "Overview" }, { url: "/me/homework", title: "Homework" }, { url: "/me/ai-help", title: "AI help" }, { url: "/me/agent-logs", title: "Agent logs" }, { url: "/me/badges", title: "Badges" }];
const only = (...urls: DashboardPath[]) => ALL.filter(({ url }) => urls.includes(url));
/** One page of the dashboard, in the frame they all have. */
const On = ({ page, pages = ALL, children }: { page: DashboardPath; pages?: DashboardPages; children: ReactNode }) => (
  <DashboardFrame publicId="5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11" pages={pages} current={page}>
    {children}
  </DashboardFrame>
);
const maya: OverviewProps = { name: "Maya Okafor", email: "maya.okafor@example.com", avatarSrc: null, roles: ["FELLOW"], signIn: "You sign in with GitHub as maya-okafor.", cards: roleCards(["FELLOW"], viewer("FELLOW")) };
const turnedIn = { itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE" as const, state: "turned-in" as const, at: new Date("2027-02-03T17:00:00Z"), shared: null };

const meta = {
  title: "Pages/Dashboard",
  parameters: { pathname: "/me" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: save.install,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Their teams, with who else is on them. */
export const OnATeam: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} teams={[{ id: "owls", name: "Night Owls", cohort: "C12", section: "Friday 3:00 PM", project: "A map of late-night study spots", projectUrl: "https://owls.example.com", repoUrl: null, others: [{ name: "Ana Lima", profile: "/people/ana", image: null }, { name: "Ben Cole", profile: null, image: null }], partners: ["Tomas Reyes"], keys: [{ environment: "PRODUCTION", name: null, shares: false, owner: "PARTNER", stopped: null, lastDay: "May 14, 2027", parts: [{ name: "generate", used: 1.4, limit: 3, unit: "usd", period: "month" }, { name: "summarize", used: 2.8, limit: 3, unit: "usd", period: "month" }, { name: "image", used: 0, limit: 3, unit: "usd", period: "month" }] }, { environment: "STAGING", name: null, shares: false, owner: null, stopped: "is paused", lastDay: "No last day", parts: [{ name: "generate", used: 0, limit: 3, unit: "usd", period: "month" }] }] }]} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const team = within(canvas.getByRole("region", { name: "Your team" }));
    await expect(team.getByRole("heading", { name: "Night Owls" })).toBeVisible();
    const others = within(team.getByRole("list", { name: "Also on Night Owls" }));
    await expect(others.getAllByRole("listitem")).toHaveLength(2);
    await expect(others.getByRole("link", { name: "Ana Lima" })).toHaveAttribute("href", "/people/ana");
    // Ben's profile is private.
    await expect(others.getByText("Ben Cole").closest("a")).toBeNull();
    await expect(team.getByText("EPL partner: Tomas Reyes. They see the team's name, its project with its links, and the names of who's on it now, with the pictures and profiles that members can open.")).toBeVisible();
    await expect(team.getByRole("link", { name: "Public page of Night Owls" })).toHaveAttribute("href", "/projects/owls");
    await expect(team.getByRole("link", { name: "Open the project of Night Owls, in a new tab" })).toHaveAttribute("href", "https://owls.example.com");
    // What the project used, for each of its sites, and never a key or whose it was.
    const production = team.getByRole("list", { name: "Limits of the production key of Night Owls" });
    await expect(production).toHaveTextContent("$1.40 of $3.00 a month, $1.60 left");
    await expect(production).toHaveTextContent("$2.80 of $3.00 a month, $0.20 left");
    await expect(production).toHaveTextContent("Close to the limit");
    await expect(team.getByText("Staging", { exact: true }).parentElement).toHaveTextContent("Staging is paused");
    // Only the production key uses a partner's backend.
    await expect(team.getAllByText(/An EPL partner owns the model backend this key uses\..*they may be able to read your prompts and the answers/)).toHaveLength(1);
  },
};

export const Fellow: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} backendNotices={{ partner: { since: "2027-03-02", named: true }, staff: false, other: false }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your dashboard" })).toBeVisible();
    await expect(canvas.getByText(/^Only you can open this page/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See your profile" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Your account", "Fellow"]);
    const menu = within(canvas.getAllByRole("navigation", { name: "Your dashboard" })[0]!);
    await expect(menu.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/me", "/me/homework", "/me/ai-help", "/me/agent-logs", "/me/badges"]);
    await expect(menu.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    // What a partner sees of them is on the first page, and not only with their AI help.
    await expect(canvas.getByText(/An EPL partner owns the model backend your key uses\. They can see your name/)).toBeVisible();
  },
};

export const Homework: Story = {
  render: () => (
    <On page="/me/homework">
      <HomeworkFeed
        feed={{
          own: true,
          todo: [{ itemId: "b", week: 2, title: "Coat check", kind: "WRITING", state: "started", at: new Date("2027-02-12T17:00:00Z"), href: "/homework/week/2/coat-check", shared: null }],
          items: [{ ...turnedIn, href: "/homework/week/1/longest-name" }],
        }}
      />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Coat check" })).toHaveAttribute("href", "/homework/week/2/coat-check");
  },
};

/** Whoever owned the backend left, and it still isn't CTP's. A TA is told too. */
export const BackendWithoutOwner: Story = {
  tags: ["!design-system"],
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview {...maya} roles={["TA"]} cards={roleCards(["TA"], viewer())} backendNotices={{ partner: null, staff: false, other: true }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Someone other than CTP owns the model backend your key uses\. This platform doesn't show them what you write, but they may be able to read your prompts/)).toBeVisible();
  },
};

/** Someone on staff owns the backend their key uses. It doesn't say who. */
export const StaffBackend: Story = {
  render: () => (
    <On page="/me">
      <Overview {...maya} backendNotices={{ partner: null, staff: true, other: false }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Someone on staff owns the model backend your key uses\. This platform doesn't show them what you write, but they may be able to read your prompts/)).toBeVisible();
  },
};

/** An EPL partner owns the backend their key uses, so they're told what that partner sees. */
export const PartnerPays: Story = {
  render: () => (
    <On page="/me/ai-help">
      <PartnerNotice since="2027-03-02" named />
      <HelpUseSection now={now} use={{ own: true, limits: [{ name: "Hints", times: [], quota: quotaOf({ limit: 12, used: 0, start: new Date("2027-02-10T05:00:00Z"), end: new Date("2027-02-11T05:00:00Z"), now, since: undefined }) }], tokens: [], voice: [], code: null, models: null }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/An EPL partner owns the model backend your key uses\. They can see your name and that you've used it since Mar 2, 2027/)).toBeVisible();
    await expect(canvas.getByRole("heading", { level: 2, name: "Your AI help" })).toBeVisible();
  },
};

export const Badges: Story = {
  render: () => (
    <On page="/me/badges">
      <OwnBadges
        badges={[
          { kind: "LEVEL", label: "FE2", picture: "/badges/fe2.webp", shown: true },
          { kind: "DEVOPS", label: "DevOps", picture: "/badges/devops.webp", shown: false },
        ]}
      />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("switch", { name: "Show DevOps on my profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalled());
  },
};

/** Someone with more than one role sees each of them. Being an instructor comes from their section. With one page there's no menu. */
export const SeveralRoles: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview name="Carlos Benitez" email="carlos.benitez@example.com" avatarSrc={null} roles={["STAFF", "INSTRUCTOR"]} signIn="You sign in with GitHub as carlos." cards={roleCards(["STAFF", "INSTRUCTOR"], viewer("INSTRUCTOR"), [{ slug: "friday", name: "Friday 3:00 PM", count: 2 }], true)} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Your account", "Staff", "Instructor"]);
    await expect(canvas.getByRole("link", { name: "Who turned in what" })).toHaveAttribute("href", "/homework/review");
    await expect(canvas.getByRole("link", { name: "Flagged to share, Friday 3:00 PM (2)" })).toBeVisible();
    await expect(canvas.queryByRole("navigation", { name: "Your dashboard" })).toBeNull();
  },
};

export const Partner: Story = {
  render: () => (
    <On page="/me" pages={only("/me")}>
      <Overview name="tomas.reyes@example.com" email="tomas.reyes@example.com" avatarSrc={null} roles={["EPL_PARTNER"]} signIn="You sign in with a link we email you." cards={roleCards(["EPL_PARTNER"], viewer())} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("You sign in with a link we email you.")).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent(/homework/i);
  },
};

/** They can read what they turned in, and there's nothing left to do. */
export const Dropped: Story = {
  render: () => (
    <On page="/me" pages={only("/me", "/me/homework")}>
      <Overview {...maya} cards={roleCards(["FELLOW"], { ...viewer("FELLOW"), droppedOut: true })} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^You're not in a cohort right now/)).toBeVisible();
    await expect(canvas.getAllByRole("link").map((link) => link.getAttribute("href"))).not.toContain("/homework");
  },
};
export const DroppedHomework: Story = {
  render: () => (
    <On page="/me/homework" pages={only("/me", "/me/homework")}>
      <HomeworkFeed feed={{ own: true, dropped: true, todo: [], items: [{ ...turnedIn, href: "/homework/review/a" }] }} />
    </On>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "To do" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "The longest name on the list" })).toHaveAttribute("href", "/homework/review/a");
  },
};

/** A link to a part of the page as it was before goes on to that part's own page. */
export const OldLink: Story = {
  render: () => <MovedParts parts={oldParts(ALL)} />,
  play: async () => {
    try {
      window.location.hash = "teams";
      window.location.hash = "badges";
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/me/badges"));
      await expect(routerMock.replace).not.toHaveBeenCalledWith("/me/teams");
    } finally {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  },
};
