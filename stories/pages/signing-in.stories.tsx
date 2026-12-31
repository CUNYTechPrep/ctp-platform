import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SigningIn } from "../../app/me/profile/signing-in";

/** The end of someone's own page. Nobody else has it. */
const meta = {
  title: "Pages/Signing in",
  component: SigningIn,
  args: { email: "maya.okafor@example.com", roles: ["FELLOW"], signIn: "You sign in with GitHub as maya-okafor." },
  parameters: { pathname: "/me/profile" },
} satisfies Meta<typeof SigningIn>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fellow: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("You sign in with GitHub as maya-okafor.")).toBeVisible();
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  },
};

/** Someone who can use GitHub and email links. Links only work once the app is set up. */
export const AppToSetUp: Story = {
  args: { roles: ["MENTOR"], app: "none" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "Set up an authenticator app" })).toHaveAttribute("href", "/me/authenticator");
  },
};

export const AppConnected: Story = {
  args: { roles: ["MENTOR", "ALUMNI"], app: "connected", signIn: "You sign in with GitHub as maya-okafor or a link we email you and a code from your app." },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/^Your authenticator app is connected\./)).toBeVisible();
    await expect(within(canvasElement).queryByRole("link")).toBeNull();
  },
};

export const Partner: Story = { args: { email: "tomas.reyes@example.com", roles: ["EPL_PARTNER"], signIn: "You sign in with a link we email you and a code from your app." } };
