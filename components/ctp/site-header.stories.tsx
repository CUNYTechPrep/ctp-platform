import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SiteHeader } from "@/components/ctp/site-header";
import { UserMenu } from "@/components/ctp/user-menu";

const meta = {
  title: "CTP/SiteHeader",
  component: SiteHeader,
  parameters: { pathname: "/directory" },
} satisfies Meta<typeof SiteHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignedOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
    // The directory and the help pages are for people who are signed in.
    await expect(canvas.queryByRole("link", { name: "Directory" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Help" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Design System" })).toBeNull();
  },
};

export const SignedIn: Story = {
  render: () => (
    <SiteHeader
      inProgram
      isMember
      userMenu={
        <UserMenu
          name="Maya Okafor"
          email="maya.okafor@example.com"
          image={null}
          roles={["FELLOW"]}
          publicId="5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11"
        />
      }
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Homework" })).toHaveAttribute("href", "/homework");
    // The current section is marked for assistive tech.
    await expect(within(canvasElement).getByRole("link", { name: "Directory" })).toHaveAttribute("aria-current", "page");
    // On the live site, the design system is in the help pages.
    await expect(within(canvasElement).queryByRole("link", { name: "Design System" })).toBeNull();
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).toHaveAttribute("href", "/docs");
  },
};

/** On your own computer the design system has a link of its own, and only that one is current there. */
export const InTheDesignSystem: Story = {
  args: { inProgram: true, showDesign: true, isMember: true },
  parameters: { pathname: "/docs/design-ctp" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Design System" })).toHaveAttribute("aria-current", "page");
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).not.toHaveAttribute("aria-current");
  },
};

/** On the live site it's one of the help pages. */
export const InTheDesignSystemLive: Story = {
  args: { inProgram: true, isMember: true },
  parameters: { pathname: "/docs/design-ctp" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Help" })).toHaveAttribute("aria-current", "page");
  },
};

// The mobile menu button is md:hidden, so at the test browser's width it is not in the
// accessibility tree. Its Sheet is covered by the UI/Sheet story.
export const MobileNavigationButton: Story = {
  play: async ({ canvasElement }) => {
    // The button is in the DOM; md:hidden keeps it out of the accessibility tree at this width.
    await expect(canvasElement.querySelector('button[aria-label="Open navigation menu"]')).not.toBeNull();
  },
};
