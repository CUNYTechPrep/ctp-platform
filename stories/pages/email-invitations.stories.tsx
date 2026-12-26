import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { EmailInvitations } from "../../app/admin/invitations/email-invitations";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { EMAIL_BATCH_MAX } from "../../lib/invitations/schema";

const send = createFetchStub(() => jsonResponse({ sent: [], failed: [], stopped: null }));
/** Answers as if every email went out. */
const sendAll = async (_input: RequestInfo | URL, init?: RequestInit) =>
  jsonResponse({ sent: (JSON.parse(String(init?.body)) as { ids: string[] }).ids, failed: [], stopped: null });

const idsOf = (call: unknown) => (JSON.parse(String((call as [string, RequestInit])[1].body)) as { ids: string[] }).ids;

const meta = {
  title: "Pages/Admin email invitations",
  component: EmailInvitations,
  args: {
    invitations: [
      { id: "i1", email: "ada@example.org", role: "MENTOR", emailedAt: null },
      { id: "i2", email: "grace@example.org", role: "ALUMNI", emailedAt: null },
      { id: "i3", email: "lena@partner.example", role: "EPL_PARTNER", emailedAt: new Date("2026-12-20T15:00:00Z") },
    ],
  },
  parameters: { pathname: "/admin/invitations" },
  beforeEach: send.install,
} satisfies Meta<typeof EmailInvitations>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EmailsOnlyTheChosen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    send.spy.mockImplementation(sendAll);
    await expect(canvas.getByRole("button", { name: "Email invitations" })).toBeDisabled();
    await expect(canvas.getByText("EPL Partner, emailed Dec 20, 2026")).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: "grace@example.org" }));
    await userEvent.click(canvas.getByRole("button", { name: "Email 1 person" }));
    await waitFor(() => expect(send.spy).toHaveBeenCalledTimes(1));
    await expect(idsOf(send.spy.mock.calls[0])).toEqual(["i2"]);
    await waitFor(() => expect(canvas.getByRole("checkbox", { name: "grace@example.org" })).not.toBeChecked());
  },
};

export const EveryoneNotEmailedYet: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Choose everyone not emailed yet (2)" }));
    await expect(canvas.getByRole("checkbox", { name: "lena@partner.example" })).not.toBeChecked();
    await expect(canvas.getByRole("button", { name: "Email 2 people" })).toBeEnabled();
  },
};

export const ManyGoInTurns: Story = {
  args: {
    invitations: Array.from({ length: EMAIL_BATCH_MAX + 1 }, (_, i) => ({ id: `m${i}`, email: `mentor${i}@example.org`, role: "MENTOR" as const, emailedAt: null })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    send.spy.mockImplementation(sendAll);
    await userEvent.click(canvas.getByRole("button", { name: /^Choose everyone/ }));
    await userEvent.click(canvas.getByRole("button", { name: `Email ${EMAIL_BATCH_MAX + 1} people` }));
    await waitFor(() => expect(send.spy).toHaveBeenCalledTimes(2));
    await expect(idsOf(send.spy.mock.calls[1])).toEqual([`m${EMAIL_BATCH_MAX}`]);
  },
};

export const StoppedByTheDailyLimit: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    send.spy.mockImplementation(async () => jsonResponse({ sent: ["i1"], failed: [], stopped: "Send the rest tomorrow." }));
    await userEvent.click(canvas.getByRole("button", { name: /^Choose everyone/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Email 2 people" }));
    await expect(await canvas.findByText("1 person emailed, but not everyone")).toBeVisible();
    await expect(canvas.getByText("Send the rest tomorrow.")).toBeVisible();
    // Whoever was left out stays chosen.
    await expect(canvas.getByRole("checkbox", { name: "ada@example.org" })).not.toBeChecked();
    await expect(canvas.getByRole("checkbox", { name: "grace@example.org" })).toBeChecked();
  },
};

export const AnswerLost: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    send.spy.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    await userEvent.click(canvas.getByRole("checkbox", { name: "ada@example.org" }));
    await userEvent.click(canvas.getByRole("button", { name: "Email 1 person" }));
    await expect(await canvas.findByText("We can't tell who was emailed")).toBeVisible();
  },
};

export const NobodyWaiting: Story = {
  args: { invitations: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Nobody has an open invitation with an email address.")).toBeVisible();
  },
};
