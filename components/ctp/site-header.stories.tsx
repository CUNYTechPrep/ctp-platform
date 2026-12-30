import type { Meta, StoryObj } from "@storybook/react-vite";
import { page } from "vitest/browser";
import { expect, waitFor, within } from "storybook/test";

import { SiteHeader } from "@/components/ctp/site-header";
import { UserMenu } from "@/components/ctp/user-menu";

const meta = {
  title: "CTP/SiteHeader",
  component: SiteHeader,
  parameters: { pathname: "/directory" },
} satisfies Meta<typeof SiteHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const maya = <UserMenu name="Maya Okafor" email="maya.okafor@example.com" image={null} roles={["FELLOW"]} publicId="5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11" />;

export const SignedOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    // The logo has the name in it, so only the text next to it is read.
    await expect(canvas.getByRole("link", { name: "CUNY Tech Prep Platform" }).querySelector("img")).toHaveAttribute("alt", "");
    // The directory and the help pages are for people who are signed in.
    await expect(canvas.queryByRole("link", { name: "Directory" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Help" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Design System" })).toBeNull();
    // Without a page to go to there's no menu.
    await expect(canvas.queryByRole("navigation")).toBeNull();
    await expect(canvasElement.querySelector('button[aria-label="Open navigation menu"]')).toBeNull();
  },
};

export const SignedIn: Story = {
  render: () => (
    <SiteHeader
      hasHomework
      hasClassDocs
      isMember
      userMenu={maya}
    />
  ),
  play: async ({ canvasElement }) => {
    // There's no home page: the name and the first link go to the dashboard.
    await expect(within(canvasElement).queryByRole("link", { name: "Home" })).toBeNull();
    await expect(within(canvasElement).getByRole("link", { name: "CUNY Tech Prep Platform" })).toHaveAttribute("href", "/me");
    await expect(within(canvasElement).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/me");
    await expect(within(canvasElement).getByRole("link", { name: "Homework" })).toHaveAttribute("href", "/homework");
    await expect(within(canvasElement).getByRole("link", { name: "Class docs" })).toHaveAttribute("href", "/class-docs");
    // The current section is marked for assistive tech.
    await expect(within(canvasElement).getByRole("link", { name: "Directory" })).toHaveAttribute("aria-current", "page");
    // A deployed platform doesn't have the development help.
    await expect(within(canvasElement).queryByRole("link", { name: "Development help" })).toBeNull();
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/docs");
  },
};

/** Their only track has no syllabus yet, so there's no link to one. */
export const WithoutASyllabus: Story = {
  args: { hasHomework: true, isMember: true, userMenu: maya },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Homework" })).toBeVisible();
    await expect(within(canvasElement).queryByRole("link", { name: "Class docs" })).toBeNull();
  },
};

/** On your own computer the development help has a link of its own, and only that one is current there. */
export const InTheDevelopmentHelp: Story = {
  args: { hasHomework: true, hasClassDocs: true, showDevHelp: true, isMember: true },
  parameters: { pathname: "/dev-help/design/ctp" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Development help" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).not.toHaveAttribute("aria-current");
  },
};

/** The whole name fits next to the buttons and the links, on the narrowest phone too. */
export const OnAPhone: Story = {
  args: { hasHomework: true, hasClassDocs: true, showDevHelp: true, isMember: true, userMenu: maya },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const { innerWidth, innerHeight } = window;
    const header = canvasElement.querySelector("header")!;
    const name = within(canvasElement).getByText("CUNY Tech Prep Platform");
    try {
      for (const width of [320, 360, 390, 768, 1024]) {
        await page.viewport(width, 800);
        await waitFor(() => expect(window.innerWidth).toBe(width));
        await expect(header.scrollWidth).toBeLessThanOrEqual(width);
        await expect(name.scrollWidth).toBeLessThanOrEqual(Math.ceil(name.getBoundingClientRect().width));
        await expect(name.getBoundingClientRect().height).toBeLessThan(64);
      }
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  },
};

/** Staff who don't teach have no homework. The staff of a track still read its class docs. */
export const TrackStaff: Story = {
  args: { isMember: true, hasClassDocs: true },
  play: async ({ canvasElement }) => {
    const links = [...canvasElement.querySelectorAll('nav[aria-label="Main"] a')].map(({ textContent }) => textContent);
    await expect(links).toEqual(["Dashboard", "Class docs", "Directory", "Help"]);
  },
};

/** A fellow who was dropped: signed in, without the directory. */
export const WithoutTheDirectory: Story = {
  args: { isMember: true, hasDirectory: false, userMenu: maya },
  parameters: { pathname: "/me" },
  play: async ({ canvasElement }) => {
    const links = [...canvasElement.querySelectorAll("nav a")].map(({ textContent }) => textContent);
    await expect(links).toContain("Dashboard");
    await expect(links).not.toContain("Directory");
  },
};

// The mobile menu button is lg:hidden, so at the test browser's width it is not in the
// accessibility tree. Its Sheet is covered by the UI/Sheet story.
export const MobileNavigationButton: Story = {
  args: { isMember: true },
  play: async ({ canvasElement }) => {
    // The button is in the DOM; lg:hidden keeps it out of the accessibility tree at this width.
    await expect(canvasElement.querySelector('button[aria-label="Open navigation menu"]')).not.toBeNull();
  },
};
