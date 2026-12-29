import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { encode } from "uqr";

import { CodeView } from "../../app/sign-in/code/code-view";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";

const setUpLink = "otpauth://totp/CUNY%20Tech%20Prep:pat%40example.com?secret=MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23&issuer=CUNY%20Tech%20Prep&algorithm=SHA1&digits=6&period=30";
const connect = { squares: encode(setUpLink, { border: 4 }).data, setUpLink, setUpKey: "MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23" };
const backupCodes = ["abcde-23456", "fghjk-34567", "mnpqr-45678", "stuvw-56789", "xyzab-67892", "cdefg-78923", "hjkmn-89234", "pqrst-92345", "uvwxy-23457", "zabcd-34568"];
const connected = createFetchStub(() => jsonResponse({ ok: true, backupCodes }));
const usedBackup = createFetchStub(() => jsonResponse({ ok: true, left: 1 }));
const lastBackup = createFetchStub(() => jsonResponse({ ok: true, left: 0 }));
const wrong = createFetchStub(() => jsonResponse({ error: "validation", message: "That code isn't right. Wait for the next one in your app, then type it." }, 422));
const sent = (stub: typeof wrong) => (stub.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);

const meta = {
  title: "Pages/Sign-in code",
  component: CodeView,
  args: { next: "/me", email: "pat@example.com", connect: null },
  parameters: { pathname: "/sign-in/code" },
} satisfies Meta<typeof CodeView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first time: the app reads the QR code, or someone types the key. Then they get backup codes, once. */
export const FirstTime: Story = {
  args: { connect },
  beforeEach: connected.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: /QR code/ })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Open it in your app" })).toHaveAttribute("href", setUpLink);
    await expect(canvas.getByText("MZXW 6YTB OIMZ XW6Y TBOI MZXW 6YTB OI23")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Connect and sign in" })).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Code from the app" }), "123456{Enter}");
    await expect(await canvas.findByRole("heading", { name: "Save your backup codes" })).toBeVisible();
    await expect(sent(connected)).toEqual([["/api/sign-in/code", { code: "123456" }]]);
    await expect(within(canvas.getByRole("list", { name: "Backup codes" })).getAllByRole("listitem")).toHaveLength(10);
    await expect(canvas.queryByRole("img")).toBeNull();
  },
};

/** The QR code to scan, before anything is typed. */
export const Connect: Story = { args: { connect } };

export const EveryTimeAfter: Story = {
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("textbox", { name: "Code" });
    await expect(box).toHaveAttribute("autocomplete", "one-time-code");
    await expect(box).toHaveAccessibleDescription(/Type one of your backup codes/);
  },
};

export const WrongCode: Story = {
  beforeEach: wrong.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "000000");
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    await expect(await canvas.findByText(/That code isn't right/)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Code" })).toHaveValue("");
  },
};

export const WithABackupCode: Story = {
  beforeEach: usedBackup.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "abcde-23456{Enter}");
    await expect(await canvas.findByRole("heading", { name: "You're signed in" })).toBeVisible();
    await expect(canvas.getByText(/You have 1 left/)).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Continue" })).toBeEnabled());
  },
};

export const LastBackupCode: Story = {
  beforeEach: lastBackup.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "abcde-23456{Enter}");
    await expect(await canvas.findByText(/That was your last one/)).toBeVisible();
  },
};
