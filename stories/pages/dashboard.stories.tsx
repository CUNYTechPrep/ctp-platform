import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { DashboardView } from "../../app/me/dashboard-view";
import { Toaster } from "../../components/ui/sonner";
import { roleCards } from "../../lib/dashboard/role-cards";
import { quotaOf } from "../../lib/homework/quota";

const save = createFetchStub(() => jsonResponse({ ok: true }));
const now = new Date("2027-02-10T20:00:00Z");
const place = (role: "FELLOW" | "INSTRUCTOR") => ({ role, sectionId: "friday", sectionName: "Friday", sectionSlug: "friday", cohortId: "spring", semesterId: "spring" });
const viewer = (role?: "FELLOW" | "INSTRUCTOR") => ({ userId: "me", places: role ? [place(role)] : [] });

const meta = {
  title: "Pages/Dashboard",
  component: DashboardView,
  args: {
    name: "Maya Okafor",
    email: "maya.okafor@example.com",
    avatarSrc: null,
    roles: ["FELLOW"],
    signIn: "You sign in with GitHub as maya-okafor.",
    publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11",
    cards: roleCards(["FELLOW"], viewer("FELLOW")),
    badges: [
      { kind: "LEVEL", label: "FE2", picture: "/badges/fe2.webp", shown: true },
      { kind: "DEVOPS", label: "DevOps", picture: "/badges/devops.webp", shown: false },
    ],
    homework: {
      own: true,
      todo: [{ itemId: "b", week: 2, title: "Coat check", kind: "WRITING", state: "started", at: new Date("2027-02-12T17:00:00Z"), href: "/homework/week/2/coat-check", shared: null }],
      items: [{ itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE", state: "turned-in", at: new Date("2027-02-03T17:00:00Z"), href: "/homework/week/1/longest-name", shared: null }],
    },
    agentLogs: { userId: "me", homework: [], entry: null },
    helpUse: { own: true, limits: [{ name: "Hints", times: [], quota: quotaOf({ limit: 12, used: 0, start: new Date("2027-02-10T05:00:00Z"), end: new Date("2027-02-11T05:00:00Z"), now, since: undefined }) }], tokens: [], voice: [], code: null, models: null },
    now,
  },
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
} satisfies Meta<typeof DashboardView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Their teams, with who else is on them. */
export const OnATeam: Story = {
  args: { teams: [{ id: "owls", name: "Night Owls", cohort: "C12", section: "Friday 3:00 PM", project: "A map of late-night study spots", projectUrl: "https://owls.example.com", repoUrl: null, others: ["Ana Lima", "Ben Cole"], partners: ["Tomas Reyes"], keys: [{ environment: "PRODUCTION", partner: true, stopped: null, lastDay: "May 14, 2027", parts: [{ name: "generate", used: 1.4, limit: 3, unit: "usd", period: "month" }, { name: "summarize", used: 2.8, limit: 3, unit: "usd", period: "month" }, { name: "image", used: 0, limit: 3, unit: "usd", period: "month" }] }, { environment: "STAGING", partner: false, stopped: "is paused", lastDay: "No last day", parts: [{ name: "generate", used: 0, limit: 3, unit: "usd", period: "month" }] }] }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Your team" })).toHaveAttribute("href", "#teams");
    const team = within(canvas.getByRole("region", { name: "Your team" }));
    await expect(team.getByRole("heading", { name: "Night Owls" })).toBeVisible();
    await expect(team.getByText("With Ana Lima and Ben Cole.")).toBeVisible();
    await expect(team.getByText("EPL partner: Tomas Reyes. They see the team's name, its project with its links, and the names of who's on it now.")).toBeVisible();
    await expect(team.getByRole("link", { name: "Open the project of Night Owls, in a new tab" })).toHaveAttribute("href", "https://owls.example.com");
    // What the project used, for each of its sites, and never a key or whose it was.
    const production = team.getByRole("list", { name: "Limits of the production key of Night Owls" });
    await expect(production).toHaveTextContent("$1.40 of $3.00 a month, $1.60 left");
    await expect(production).toHaveTextContent("$2.80 of $3.00 a month, $0.20 left");
    await expect(production).toHaveTextContent("Close to the limit");
    await expect(team.getByText("Staging", { exact: true }).parentElement).toHaveTextContent("Staging is paused");
    // Only the production key uses a partner's backend.
    await expect(team.getAllByText(/An EPL partner owns the model backend this key uses/)).toHaveLength(1);
  },
};

export const Fellow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Your dashboard" })).toBeVisible();
    await expect(canvas.getByText(/^Only you can open this page/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "See your profile" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11");
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Your account", "Fellow", "Homework", "Your AI help", "Your agent logs", "Badges"]);
    // Every link to a part of the page has somewhere to go.
    for (const link of within(canvas.getByRole("navigation", { name: "On this page" })).getAllByRole("link")) await expect(canvasElement.querySelector(link.getAttribute("href")!)).not.toBeNull();
    await userEvent.click(canvas.getByRole("switch", { name: "Show DevOps on my profile" }));
    await waitFor(() => expect(save.spy).toHaveBeenCalled());
  },
};

/** An EPL partner owns the backend their key uses, so they're told what that partner sees. */
export const PartnerPays: Story = {
  args: { partnerNotice: { since: "2027-03-02", named: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/An EPL partner owns the model backend your key uses\. They can see your name and that you've used it since Mar 2, 2027/)).toBeVisible();
  },
};

/** Someone with more than one role sees each of them. Being an instructor comes from their section. */
export const SeveralRoles: Story = {
  args: { name: "Carlos Benitez", email: "carlos.benitez@example.com", roles: ["STAFF", "MENTOR"], signIn: "You sign in with GitHub as carlos.", cards: roleCards(["STAFF", "MENTOR"], viewer("INSTRUCTOR"), [{ slug: "friday", name: "Friday 3:00 PM", count: 2 }]), badges: [], homework: null, agentLogs: null, helpUse: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Your account", "Staff", "Mentor", "Instructor"]);
    await expect(canvas.getByRole("link", { name: "Who turned in what" })).toHaveAttribute("href", "/homework/review");
    await expect(canvas.getByRole("link", { name: "Flagged to share, Friday 3:00 PM (2)" })).toBeVisible();
    await expect(canvas.queryByRole("navigation", { name: "On this page" })).toBeNull();
  },
};

export const Partner: Story = {
  args: { name: "tomas.reyes@example.com", email: "tomas.reyes@example.com", roles: ["EPL_PARTNER"], signIn: "You sign in with a link we email you.", cards: roleCards(["EPL_PARTNER"], viewer()), badges: [], homework: null, agentLogs: null, helpUse: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("You sign in with a link we email you.")).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent(/homework/i);
  },
};

/** They can read what they turned in, and there's nothing left to do. */
export const Dropped: Story = {
  args: {
    cards: roleCards(["FELLOW"], { ...viewer("FELLOW"), droppedOut: true }),
    homework: { own: true, dropped: true, todo: [], items: [{ itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE", state: "turned-in", at: new Date("2027-02-03T17:00:00Z"), href: "/homework/review/a", shared: null }] },
    agentLogs: null,
    helpUse: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^You're not in a cohort right now/)).toBeVisible();
    await expect(canvas.getAllByRole("link").map((link) => link.getAttribute("href"))).not.toContain("/homework");
    await expect(canvas.queryByRole("heading", { name: "To do" })).toBeNull();
    await expect(canvas.getByRole("link", { name: "The longest name on the list" })).toHaveAttribute("href", "/homework/review/a");
  },
};
