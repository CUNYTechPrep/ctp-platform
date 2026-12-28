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
  cohorts: [{ key: "c12", name: "C12", detail: "Fellow" }],
  organizations: [{ key: "partner-co", name: "Partner Co", detail: "Member" }],
  isOwner: false,
  badges: [],
  visibilityNote: null as string | null,
  privatePage: null as { href: string; text: string } | null,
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
    await expect(canvas.queryByRole("link", { name: "Your dashboard" })).toBeNull();
    await expect(canvas.queryByText(/homework|visible to/i)).toBeNull();
  },
};

export const Owner: Story = {
  args: { isOwner: true, visibilityNote: "signed-in platform members" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Edit your profile" })).toHaveAttribute("href", "/me/profile");
    await expect(canvas.getByRole("link", { name: "Your dashboard" })).toHaveAttribute("href", "/me");
    await expect(canvas.getByText(/the way others see it. Visible to signed-in platform members\./)).toBeVisible();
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

/** For someone who looks after this fellow. What they find there is on a page of its own. */
export const ForTheirInstructor: Story = {
  args: { privatePage: { href: "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11/private", text: "Homework and AI help" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Homework and AI help" })).toHaveAttribute("href", "/people/5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11/private");
  },
};

const fe2 = { kind: "LEVEL" as const, label: "FE2", picture: "/badges/fe2.webp", shown: true };
const devops = { kind: "DEVOPS" as const, label: "DevOps", picture: "/badges/devops.webp", shown: true };

/** Only the badges the fellow shows, for the fellow too. */
export const WithBadges: Story = {
  args: { badges: [fe2, devops] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const badges = within(canvas.getByRole("list", { name: "Badges" })).getAllByRole("listitem");
    await expect(badges).toHaveLength(2);
    await expect(within(badges[0]!).getByText("FE2")).toBeVisible();
    // The picture says what it is, and what it means.
    await expect(within(badges[0]!).getByRole("img", { name: "Fellow Engineer 2 badge" })).toHaveAccessibleDescription("Level 2 of 4 on the Fellow Engineer ladder. CTP staff give it.");
    await expect(within(badges[1]!).getByRole("img", { name: "DevOps badge" })).toHaveAccessibleDescription("For the DevOps role on a team, from its work on GitHub or from CTP staff.");
  },
};
