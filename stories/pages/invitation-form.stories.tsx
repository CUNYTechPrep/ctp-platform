import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Toaster } from "../../components/ui/sonner";
import { InvitationForm } from "../../app/admin/invitations/invitation-form";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { EVERY_STAFF_ACCESS } from "../../lib/permissions";

const create = createFetchStub(() => jsonResponse({ warnings: [] }, 201));

const meta = {
  title: "Pages/Admin invitation form",
  component: InvitationForm,
  args: {
    cohorts: [{ id: "c1", name: "C12" }],
    organizations: [{ id: "o1", name: "Partner Co" }],
    actor: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS },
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
    // A partner's cohorts are picked on the Cohorts page.
    await expect(canvas.queryByLabelText(/^Cohort/)).toBeNull();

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

const found = { id: "alan", name: "Alan Ortiz", email: "alan@example.org", roles: ["ALUMNI"], teaching: { INSTRUCTOR: [], TA: [] }, suspended: false };
const hasAccount = createFetchStub(() => jsonResponse({ error: "has_account", message: "This person has an account already.", account: found }, 409));

/** Someone with an account doesn't get an invitation. The role goes to their account, once staff have seen whose it is. */
export const AddsTheRoleToAnAccount: Story = {
  beforeEach: hasAccount.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "alan@example.org");
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByRole("heading", { name: "Add Fellow to the account of Alan Ortiz?" })).toBeVisible();
    await expect(hasAccount.spy).toHaveBeenCalledTimes(1);
    hasAccount.spy.mockImplementation(async () => jsonResponse({ ok: true }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Add Fellow" }));
    await waitFor(() => expect(hasAccount.spy).toHaveBeenCalledTimes(2));
    const [url, init] = hasAccount.spy.mock.calls[1] as unknown as [string, RequestInit];
    await expect(url).toBe("/api/admin/people/roles");
    await expect(JSON.parse(String(init.body))).toMatchObject({ userId: "alan", from: ["ALUMNI"], to: ["ALUMNI", "FELLOW"] });
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(canvas.getByLabelText("Email")).toHaveValue("");
  },
};

const pick = async (canvasElement: HTMLElement, role: string) => {
  await userEvent.click(within(canvasElement).getByRole("combobox", { name: "Role" }));
  await userEvent.click(await within(document.body).findByRole("option", { name: role }));
  await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
};
/** The role and what they teach are saved, and what they can do isn't. The window and the error both stay. */
export const PartOfItWasSaved: Story = {
  beforeEach: hasAccount.install,
  render: (args) => (
    <>
      <InvitationForm {...args} />
      <Toaster />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.type(canvas.getByLabelText("Email"), "alan@example.org");
    await pick(canvasElement, "Staff");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Data science staff" }));
    await userEvent.click(within(canvas.getByRole("group", { name: /TA/ })).getByRole("checkbox", { name: "Web dev" }));
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));
    const dialog = within(await screen.findByRole("dialog"));
    hasAccount.spy.mockImplementation(async (url) => (String(url).endsWith("staff-access") ? jsonResponse({ message: "Try again in a moment." }, 500) : jsonResponse({ ok: true })));
    await userEvent.type(dialog.getByRole("textbox"), "They run the data track now.");
    await userEvent.click(dialog.getByRole("button", { name: "Add Staff" }));
    const said = await dialog.findByRole("alert");
    await expect(said).toHaveTextContent("Saved: the role, what they teach.");
    await expect(said).toHaveTextContent("Not saved: what they can do as staff.");
    // The role that the last save gave them counts too.
    await waitFor(() => expect(screen.getByText(/alan@example\.org is .*Staff.*TA.* now/)).toBeVisible());
    await waitFor(() => expect(screen.getByText("Nothing was changed")).toBeVisible());
    await expect(dialog.queryByRole("button", { name: "Add Staff" })).toBeNull();
    await userEvent.click(dialog.getAllByRole("button", { name: "Close" })[0]!);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByLabelText("Email")).toHaveValue("");
  },
};

/** The answer about what they can do never came, so nothing says that it wasn't saved. */
export const CouldNotTell: Story = {
  ...PartOfItWasSaved,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    await userEvent.type(canvas.getByLabelText("Email"), "alan@example.org");
    await pick(canvasElement, "Staff");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Data science staff" }));
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));
    const dialog = within(await screen.findByRole("dialog"));
    hasAccount.spy.mockImplementation(async (url) => {
      if (String(url).endsWith("staff-access")) throw new TypeError("Failed to fetch");
      return jsonResponse({ ok: true });
    });
    await userEvent.type(dialog.getByRole("textbox"), "They run the data track now.");
    await userEvent.click(dialog.getByRole("button", { name: "Add Staff" }));
    const said = await dialog.findByRole("alert");
    await expect(said).toHaveTextContent("We couldn't tell if this was saved: what they can do as staff.");
    await expect(said).not.toHaveTextContent("Not saved");
    await expect(dialog.getByRole("heading", { name: "Check what was saved" })).toBeVisible();
  },
};

const created = () => (create.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);

/** An invitation for staff says what they can do from the start. */
export const StaffWithRoles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "sam@example.org");
    await userEvent.type(canvas.getByLabelText("GitHub login"), "example-sam");
    await pick(canvasElement, "Staff");
    await expect(canvas.getByText(/Nothing is picked/)).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Data science staff" }));
    await expect(canvas.queryByText(/Nothing is picked/)).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));
    await waitFor(() => expect(created()).toHaveLength(1));
    await expect(created()[0]).toMatchObject({ role: "STAFF", staffRoles: ["DATA_SCIENCE"], extraPermissions: [], instructorTracks: [], taTracks: [] });
  },
};

/** A TA comes in with a track, and web dev staff can only give their own. */
export const TaOfATrack: Story = {
  args: { actor: { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: ["web_dev.staff"] }, gives: ["FELLOW", "INSTRUCTOR", "TA"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Email"), "sam@example.org");
    await userEvent.type(canvas.getByLabelText("GitHub login"), "example-sam");
    await pick(canvasElement, "TA");
    await expect(canvas.getByRole("button", { name: "Create invitation" })).toBeDisabled();
    await expect(canvas.getByRole("checkbox", { name: "Data science" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Web dev" }));
    await userEvent.click(canvas.getByRole("button", { name: "Create invitation" }));
    await waitFor(() => expect(created()).toHaveLength(1));
    await expect(created()[0]).toMatchObject({ role: "TA", taTracks: ["WEB_DEV"], cohortId: "" });
  },
};
