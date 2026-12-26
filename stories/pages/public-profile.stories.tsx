import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { PublicProfileView } from "../../app/people/[id]/profile-view";

const full = {
  name: "Maya Okafor",
  roles: ["FELLOW" as const],
  headline: "Web development fellow",
  pronouns: "she/her",
  location: "Queens, NY",
  bio: "Building accessible web apps for community groups.\nLooking for a front-end role after spring.",
  avatarSrc: null,
  skills: ["TypeScript", "React", "Accessibility"],
  links: [
    { label: "Website", href: "https://example.org" },
    { label: "GitHub", href: "https://github.com/maya-okafor" },
  ],
  cohorts: [{ key: "spring-2027", name: "Spring 2027 cohort", detail: "Fellow" }],
  organizations: [{ key: "partner-co", name: "Partner Co", detail: "Member" }],
  isOwner: false,
  badges: [],
  visibilityNote: null,
  homework: null,
  helpUse: null,
  agentLogs: null,
};

const meta = {
  title: "Pages/Public profile",
  component: PublicProfileView,
  args: full,
  parameters: { pathname: "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11" },
} satisfies Meta<typeof PublicProfileView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Visitor: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1, name: "Maya Okafor" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "GitHub" })).toHaveAttribute("rel", "noopener noreferrer nofollow");
    await expect(canvas.queryByRole("link", { name: "Edit your profile" })).toBeNull();
    await expect(canvas.queryByText(/homework/i)).toBeNull();
  },
};

export const Owner: Story = {
  args: { isOwner: true, visibilityNote: "signed-in platform members" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Edit your profile" })).toHaveAttribute("href", "/me/profile");
    await expect(canvas.getByText("Visible to signed-in platform members.")).toBeVisible();
  },
};

export const MinimalProfile: Story = {
  args: {
    headline: null,
    pronouns: null,
    location: null,
    bio: null,
    skills: [],
    links: [],
    cohorts: [],
    organizations: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No bio yet.")).toBeVisible();
    await expect(canvas.getByText("No cohort or organization on record.")).toBeVisible();
    await expect(canvas.getByText("No pronouns or location added")).toBeVisible();
  },
};

/** What a fellow sees on their own profile. For other people `homework` is null, and there's nothing about it. */
export const WithTheirHomework: Story = {
  args: {
    isOwner: true,
    visibilityNote: "anyone, including signed-out visitors",
    homework: { own: true, todo: [], items: [{ itemId: "a", week: 1, title: "The longest name on the list", kind: "CODE", state: "turned-in", at: new Date("2027-02-03T17:00:00Z"), href: "/homework/week/1/longest-name", shared: null }] },
  },
  play: async ({ canvasElement }) => {
    const homework = within(within(canvasElement).getByRole("region", { name: "Homework" }));
    await expect(homework.getByText(/Nobody but you, your TA/)).toBeVisible();
    await expect(homework.getByRole("link", { name: "The longest name on the list" })).toHaveAttribute("href", "/homework/week/1/longest-name");
  },
};

const fe2 = { kind: "LEVEL" as const, label: "FE2", picture: "/badges/fe2.webp", shown: true };
const devops = { kind: "DEVOPS" as const, label: "DevOps", picture: "/badges/devops.webp", shown: true };

/** What others see: only the badges the fellow shows. */
export const WithBadges: Story = {
  args: { badges: [fe2, devops] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badges = within(canvas.getByRole("list", { name: "Badges" })).getAllByRole("listitem");
    await expect(badges).toHaveLength(2);
    await expect(within(badges[0]!).getByText("FE2")).toBeVisible();
    // The picture says what it is, and what it means.
    await expect(within(badges[0]!).getByRole("img", { name: "Fellow Engineer 2 badge" })).toHaveAccessibleDescription("Level 2 of 4 on the Fellow Engineer ladder. CTP staff give it.");
    await expect(within(badges[1]!).getByRole("img", { name: "DevOps badge" })).toHaveAccessibleDescription("For the DevOps role on a team. CTP staff give it.");
    await expect(canvas.queryByText(/You choose which ones/)).toBeNull();
  },
};

/** Their own profile, with one that others don't see. */
export const OneBadgeHidden: Story = {
  args: { isOwner: true, badges: [fe2, { ...devops, shown: false }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badges = within(canvas.getByRole("list", { name: "Badges" })).getAllByRole("listitem");
    await expect(within(badges[0]!).queryByText("Only you see this")).toBeNull();
    await expect(within(badges[1]!).getByText("Only you see this")).toBeVisible();
    await expect(canvas.getByText(/You choose which ones others see/)).toBeVisible();
  },
};
