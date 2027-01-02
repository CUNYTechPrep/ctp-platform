import type { Meta, StoryObj } from "@storybook/react-vite";
import { page } from "vitest/browser";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { SiteHeader } from "@/components/ctp/site-header";
import { UserMenu } from "@/components/ctp/user-menu";
import type { SiteMenu } from "@/lib/nav/links";

const meta = {
  title: "CTP/SiteHeader",
  component: SiteHeader,
  parameters: { pathname: "/directory" },
} satisfies Meta<typeof SiteHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

const menu: SiteMenu = {
  main: [{ url: "/me", title: "Dashboard" }, { url: "/homework", title: "Homework" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/syllabus", title: "Syllabus" }, { url: "/class-docs/homework-guide", title: "Class docs", also: ["/class-docs"] }],
  more: [{ url: "/directory", title: "Directory" }],
  teams: [],
};
const maya = <UserMenu name="Maya Okafor" email="maya.okafor@example.com" image={null} roles={["FELLOW"]} />;

export const SignedOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    // The logo has the name in it, so only the text next to it is read.
    await expect(canvas.getByRole("link", { name: "CUNY Tech Prep Platform" }).querySelector("img")).toHaveAttribute("alt", "");
    // The directory and the help pages are for people who are signed in.
    await expect(canvas.queryByRole("link", { name: "Directory" })).toBeNull();
    for (const name of ["Help", "Docs"]) await expect(canvas.queryByRole("link", { name })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Design System" })).toBeNull();
    // Without a page to go to there's no menu.
    await expect(canvas.queryByRole("navigation")).toBeNull();
    await expect(canvasElement.querySelector('button[aria-label="Open the menu"]')).toBeNull();
  },
};

/** The pages themselves are in the menu on the left. The top bar only has Help and Docs. */
export const SignedIn: Story = {
  args: { menu, userMenu: maya },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // There's no home page: the name goes to the dashboard.
    await expect(canvas.getByRole("link", { name: "CUNY Tech Prep Platform" })).toHaveAttribute("href", "/me");
    await expect(canvas.getByRole("link", { name: "Help" })).toHaveAttribute("href", "/docs");
    await expect(canvas.getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/dev-help");
    for (const name of ["Homework", "Directory"]) await expect(canvas.queryByRole("link", { name })).toBeNull();
  },
};

/** Docs has a link of its own, and only that one is current there. */
export const InTheDocs: Story = {
  args: { menu },
  parameters: { pathname: "/dev-help/design/ctp" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Docs" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).not.toHaveAttribute("aria-current");
  },
};

/** The whole name fits next to the buttons and the links, on the narrowest phone too. */
export const OnAPhone: Story = {
  args: { menu, userMenu: maya },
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

/** On a phone one button has the whole menu, with Help and Docs. */
export const MenuOnAPhone: Story = {
  args: { menu, userMenu: maya },
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const { innerWidth, innerHeight } = window;
    try {
      await page.viewport(390, 800);
      await waitFor(() => expect(window.innerWidth).toBe(390));
      await userEvent.click(await within(canvasElement).findByRole("button", { name: "Open the menu" }));
      const all = within(await screen.findByRole("navigation", { name: "All pages" }));
      await waitFor(() => expect(all.getByRole("link", { name: "Directory" })).toBeVisible());
      await expect(all.getAllByRole("link").map(({ textContent }) => textContent)).toEqual(["Dashboard", "Homework", "Sprint", "Your team", "Syllabus", "Class docs", "Directory", "Help", "Docs"]);
      await expect(all.getByRole("link", { name: "Directory" })).toHaveAttribute("aria-current", "page");
    } finally {
      await page.viewport(innerWidth, innerHeight);
    }
  },
};
