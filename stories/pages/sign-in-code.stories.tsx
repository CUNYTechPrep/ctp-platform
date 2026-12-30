import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, spyOn, userEvent, waitFor, within } from "storybook/test";
import { encode } from "uqr";

import { CodeView } from "../../app/sign-in/code/code-view";
import { authClient } from "../../.storybook/mocks/auth-client";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const setUpLink = "otpauth://totp/CUNY%20Tech%20Prep:pat%40example.com?secret=MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23&issuer=CUNY%20Tech%20Prep&algorithm=SHA1&digits=6&period=30";
const connect = { squares: encode(setUpLink, { border: 4 }).data, setUpLink, setUpKey: "MZXW6YTBOIMZXW6YTBOIMZXW6YTBOI23", startedBefore: false };
const backupCodes = ["abcde-23456", "fghjk-34567", "mnpqr-45678", "stuvw-56789", "xyzab-67892", "cdefg-78923", "hjkmn-89234", "pqrst-92345", "uvwxy-23457", "zabcd-34568"];
const connected = createFetchStub(() => jsonResponse({ ok: true, backupCodes }));
const usedBackup = createFetchStub(() => jsonResponse({ ok: true, left: 1 }));
const lastBackup = createFetchStub(() => jsonResponse({ ok: true, left: 0 }));
const wrong = createFetchStub(() => jsonResponse({ error: "validation", message: "That code isn't right. Wait for the next one in your app, then type it. Still wrong? Set the time on your phone to automatic." }, 422));
const wrongBackup = createFetchStub(() => jsonResponse({ error: "validation", message: "That backup code isn't right, or it was used before. Check each letter and digit, or type another one." }, 422));
const LOCKED = "Too many wrong codes. Wait 15 minutes, then ask for a new sign-in link. Lost your phone or your app? Ask CTP staff to reset it.";
const tooMany = createFetchStub(() => jsonResponse({ error: "unavailable", message: LOCKED }, 429));
const time = { until: "3:42 PM, New York time", msLeft: 15 * 60_000 };
const sent = (stub: typeof wrong) => (stub.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);

const meta = {
  title: "Pages/Sign-in code",
  component: CodeView,
  args: { next: "/me", email: "pat@example.com", time, connect: null },
  parameters: { pathname: "/sign-in/code" },
} satisfies Meta<typeof CodeView>;

/** What paper would show: the elements that the print styles leave out. */
const leftOutOnPaper = () =>
  [...document.styleSheets]
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule): rule is CSSMediaRule => rule instanceof CSSMediaRule && rule.conditionText === "print")
    .flatMap((rule) => [...rule.cssRules])
    .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule && rule.selectorText.includes("data-print-alone") && rule.style.display === "none")
    .map((rule) => rule.selectorText)
    .join(", ");

export default meta;
type Story = StoryObj<typeof meta>;

/** The first time: the app reads the QR code, or someone types the key. Then they get backup codes, once. */
export const FirstTime: Story = {
  args: { connect },
  beforeEach: connected.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: /QR code/ })).toBeVisible();
    await expect(canvas.getByText("Open my authenticator app")).toHaveAttribute("href", setUpLink);
    await expect(canvas.getByText(/You have until 3:42 PM, New York time\./)).toBeVisible();
    await expect(canvas.queryByText(/You started this before/)).toBeNull();
    await expect(document.title).toMatch(/^Connect an authenticator app/);
    await expect(canvas.getByText("MZXW 6YTB OIMZ XW6Y TBOI MZXW 6YTB OI23")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Connect and sign in" })).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox", { name: "Code from the app" }), "123456{Enter}");
    await expect(await canvas.findByRole("heading", { name: "Save your backup codes" })).toHaveFocus();
    await expect(document.title).toMatch(/^Save your backup codes/);
    await expect(sent(connected)).toEqual([["/api/sign-in/code", { code: "123456" }]]);
    await expect(within(canvas.getByRole("list", { name: "Backup codes" })).getAllByRole("listitem")).toHaveLength(10);
    await expect(canvas.queryByRole("img")).toBeNull();
  },
};

/** Copying and printing come first. Until they say that they saved the codes, following a link asks. */
export const SavingBackupCodes: Story = {
  args: { connect },
  beforeEach: connected.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox"), "123456{Enter}");
    await canvas.findByRole("heading", { name: "Save your backup codes" });
    await expect(canvas.getAllByRole("button").map((button) => button.textContent)).toEqual(["Copy the codes", "Print", "I saved them, continue"]);

    const copy = spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await userEvent.click(canvas.getByRole("button", { name: "Copy the codes" }));
    await expect(copy).toHaveBeenCalledWith(backupCodes.join("\n"));
    await expect(await canvas.findByText("Copied")).toBeVisible();
    const print = spyOn(window, "print").mockImplementation(() => {});
    await userEvent.click(canvas.getByRole("button", { name: "Print" }));
    await expect(print).toHaveBeenCalledOnce();

    const leftOut = leftOutOnPaper();
    await expect(leftOut).not.toBe("");
    for (const gone of [canvas.getByRole("heading"), canvas.getByRole("button", { name: "Print" })]) await expect(gone.matches(leftOut)).toBe(true);
    for (const stays of [canvas.getByText(/^Backup codes for the CUNY Tech Prep platform/), ...canvas.getAllByRole("listitem")]) await expect(stays.matches(leftOut)).toBe(false);

    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const link = Object.assign(document.createElement("a"), { href: "/directory", textContent: "Directory" });
    canvasElement.appendChild(link);
    try {
      await expect(fireEvent.click(link)).toBe(false);
      await expect(ask).toHaveBeenCalledWith(expect.stringContaining("Did you save your backup codes?"));
    } finally {
      link.remove();
    }
  },
};

/** The QR code to scan, before anything is typed. */
export const Connect: Story = {
  args: { connect },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copy = spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    await userEvent.click(canvas.getByRole("button", { name: "Copy the key" }));
    await expect(copy).toHaveBeenCalledWith(connect.setUpKey);
    await expect(canvas.getByText(/Ask the person at CTP who invited you/)).toBeVisible();
  },
};

/** An earlier link showed another key, so what they scanned then never gives a right code. */
export const StartedBefore: Story = {
  args: { connect: { ...connect, startedBefore: true } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/delete the old CUNY Tech Prep entry first/)).toBeVisible();
  },
};

/** The sign-in ended while the page was open. */
export const OutOfTime: Story = {
  args: { next: "/directory", time: { ...time, msLeft: 50 } },
  play: async () => {
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/sign-in?next=%2Fdirectory&error=code_time_over"));
  },
};

export const EveryTimeAfter: Story = {
  args: {},
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole("textbox", { name: "Code" });
    await expect(box).toHaveAttribute("autocomplete", "one-time-code");
    await expect(box).toHaveAccessibleDescription(/Type one of your backup codes/);
  },
};

export const WrongCode: Story = {
  args: {},
  beforeEach: wrong.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "000000");
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    await expect(await canvas.findByText(/That code isn't right/)).toBeVisible();
    const box = canvas.getByRole("textbox", { name: "Code" });
    await expect(box).toHaveValue("");
    await expect(box).toHaveFocus();
    await expect(box).toHaveAccessibleDescription(/That code isn't right/);
  },
};

/** It stays in the box, so they can correct it. */
export const WrongBackupCode: Story = {
  args: {},
  beforeEach: wrongBackup.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "Code" });
    await userEvent.type(box, "abcde-23457{Enter}");
    await expect(await canvas.findByText(/That backup code isn't right/)).toBeVisible();
    await expect(box).toHaveValue("abcde-23457");
  },
};

/** One with digits missing isn't sent, so it's no wrong try. */
export const TooShort: Story = {
  args: {},
  beforeEach: wrong.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const before = wrong.spy.mock.calls.length;
    const box = canvas.getByRole("textbox", { name: "Code" });
    await userEvent.type(box, "123 45");
    await userEvent.click(canvas.getByRole("button", { name: "Sign in" }));
    await expect(await canvas.findByText("Type all 6 digits from your app.")).toBeVisible();
    await expect(box).toHaveFocus();
    await expect(box).toHaveValue("123 45");
    await expect(wrong.spy.mock.calls).toHaveLength(before);
  },
};

/** The sign-in is still there then, and the sign-in page would send them back here. */
export const CantStartAgain: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    authClient.signOut.mockResolvedValueOnce({ error: { message: "No" } });
    await userEvent.click(canvas.getByRole("button", { name: "Start again with a new link" }));
    await expect(await canvas.findByText("We couldn't end this sign-in. Check your connection, then try again.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Code" })).toBeEnabled();
  },
};

/** Someone's chat or note from before is still in this browser, and starting again would delete it. */
export const AsksBeforeItForgets: Story = {
  beforeEach: () => {
    localStorage.setItem("ctp-team-note:pat:owls:3", "{}");
    return () => localStorage.removeItem("ctp-team-note:pat:owls:3");
  },
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    try {
      await userEvent.click(within(canvasElement).getByRole("button", { name: "Start again with a new link" }));
      await expect(ask).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^You have a note about a team that isn't saved/));
      await expect(authClient.signOut).not.toHaveBeenCalled();
      await expect(localStorage.getItem("ctp-team-note:pat:owls:3")).toBe("{}");
    } finally {
      ask.mockRestore();
    }
  },
};

export const TooManyWrongCodes: Story = {
  args: {},
  beforeEach: tooMany.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "000000{Enter}");
    await expect(await canvas.findByText(LOCKED)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Code" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Back to sign in" })).toHaveFocus();
    await expect(canvas.queryByRole("button", { name: "Sign in" })).toBeNull();
    await expect(canvas.queryByText(/You have until/)).toBeNull();
  },
};

/** They came back with a new link before the wait was over. */
export const StillLocked: Story = {
  args: { locked: LOCKED },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(LOCKED)).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Code" })).toBeDisabled();
  },
};

export const WithABackupCode: Story = {
  args: {},
  beforeEach: usedBackup.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "abcde-23456{Enter}");
    await expect(await canvas.findByRole("heading", { name: "You're signed in" })).toHaveFocus();
    await expect(canvas.getByText(/You have 1 left/)).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Continue" })).toBeEnabled());
  },
};

export const LastBackupCode: Story = {
  args: {},
  beforeEach: lastBackup.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Code" }), "abcde-23456{Enter}");
    await expect(await canvas.findByText(/That was your last one/)).toBeVisible();
  },
};
