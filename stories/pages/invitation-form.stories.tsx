import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { InvitationForm } from "../../app/admin/invitations/invitation-form";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";

const create = createFetchStub(() => jsonResponse({ warnings: [] }, 201));

const meta = {
  title: "Pages/Admin invitation form",
  component: InvitationForm,
  args: {
    cohorts: [{ id: "c1", name: "Spring 2027 cohort" }],
    organizations: [{ id: "o1", name: "Partner Co" }],
  },
  parameters: { pathname: "/admin/invitations" },
  beforeEach: create.install,
} satisfies Meta<typeof InvitationForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // No email and no GitHub login: the create button is disabled before anything is typed.
    await expect(canvas.getByRole("button", { name: "Create invitation" })).toBeDisabled();
  },
};

// A GitHub login alone cannot sign in for a magic-link role, so the form blocks it.
export const BlockedForPartner: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.click(canvas.getByLabelText("Role"));
    await userEvent.click(await screen.findByRole("option", { name: "EPL Partner" }));
    // Radix sets pointer-events: none on <body> while the select is open; wait for it to close.
    await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"));
    await userEvent.type(canvas.getByLabelText("GitHub login"), "octocat");
    await expect(await canvas.findByText("This invitation cannot be created")).toBeVisible();
    await expect(canvas.getByText(/Add the email address for this invitation/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Create invitation" })).toBeDisabled();

    // Adding the email fixes it.
    await userEvent.type(canvas.getByLabelText("Email"), "partner@example.org");
    await waitFor(() => expect(canvas.getByRole("button", { name: "Create invitation" })).toBeEnabled());
    await expect(canvas.queryByText("This invitation cannot be created")).toBeNull();
  },
};

// Email only for a GitHub-only role is allowed, with a warning.
export const WarningButAllowed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "ada@example.org");
    await expect(await canvas.findByText("Check before you send")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Create invitation" })).toBeEnabled();
  },
};

export const SubmitSendsInvitation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "ada@example.org");
    await userEvent.type(canvas.getByLabelText("GitHub login"), "ada-lovelace");
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));

    await waitFor(() => expect(create.spy).toHaveBeenCalledTimes(1));
    const [url, init] = create.spy.mock.calls[0] as unknown as [string, RequestInit];
    await expect(url).toBe("/api/admin/invitations");
    await expect(JSON.parse(String(init.body))).toMatchObject({
      email: "ada@example.org",
      githubLogin: "ada-lovelace",
      role: "FELLOW",
      cohortId: "",
      organizationId: "",
    });
  },
};
