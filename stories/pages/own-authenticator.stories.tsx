import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { encode } from "uqr";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { AuthenticatorView } from "../../app/me/authenticator/authenticator-view";

const setUpLink = "otpauth://totp/CUNY%20Tech%20Prep:pat%40example.com?secret=MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23&issuer=CUNY%20Tech%20Prep&algorithm=SHA1&digits=6&period=30";
const connect = { squares: encode(setUpLink, { border: 4 }).data, setUpLink, setUpKey: "MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23", startedBefore: false };
const connected = createFetchStub(() => jsonResponse({ ok: true, backupCodes: ["abcde-23456", "fghjk-34567"] }));
const wrong = createFetchStub(() => jsonResponse({ error: "validation", message: "That code isn't right. Wait for the next one in your app, then type it." }, 422));

const meta = {
  title: "Pages/Your authenticator app",
  component: AuthenticatorView,
  args: { email: "pat@example.com", connect },
  parameters: { pathname: "/me/authenticator" },
} satisfies Meta<typeof AuthenticatorView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone who signed in with GitHub. After this, email links work for them too. */
export const SetUp: Story = {
  beforeEach: connected.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Connect" })).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Code from the app" }), "123456{Enter}");
    await expect(await canvas.findByRole("heading", { name: "Save your backup codes" })).toHaveFocus();
    const [url, init] = connected.spy.mock.calls.at(-1) as unknown as [string, RequestInit];
    await expect([url, init.body]).toEqual(["/api/me/authenticator", JSON.stringify({ code: "123456" })]);
  },
};

export const ToSetUp: Story = {};

export const WrongCode: Story = {
  beforeEach: wrong.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code from the app" }), "111111{Enter}");
    await expect(await canvas.findByText(/That code isn't right/)).toBeVisible();
    const box = canvas.getByRole("textbox", { name: "Code from the app" });
    await expect(box).toHaveValue("");
    await expect(box).toHaveFocus();
    await expect(box).toHaveAccessibleDescription(/That code isn't right/);
  },
};

export const Connected: Story = {
  args: { connect: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("heading", { name: "Your authenticator app" })).toBeVisible();
    await expect(within(canvasElement).queryByRole("textbox")).toBeNull();
  },
};
