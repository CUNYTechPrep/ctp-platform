import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Toaster } from "../../components/ui/sonner";
import { ImportForm } from "../../app/admin/invitations/import-form";
import type { ImportRow } from "../../lib/invitations/import-rows";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";

const rows: ImportRow[] = [
  { email: "ada@example.org", will: "invite" },
  { email: "grace@example.org", will: "invite" },
  { email: "alan@example.org", will: "add", name: "Alan Ortiz", roles: ["ALUMNI"], suspended: false, note: null },
];
const upload = createFetchStub(() => jsonResponse({ rows, seen: "abc" }));

const meta = {
  title: "Pages/Admin invitations from a CSV",
  component: ImportForm,
  args: {
    cohorts: [{ id: "c1", name: "C12" }],
    organizations: [{ id: "o1", name: "Partner Co" }],
  },
  parameters: { pathname: "/admin/invitations" },
  beforeEach: upload.install,
} satisfies Meta<typeof ImportForm>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const choose = (canvas: Canvas, text: string) => userEvent.upload(canvas.getByLabelText("CSV file"), new File([text], "people.csv", { type: "text/csv" }));

async function chooseRole(canvas: Canvas, name: string) {
  await userEvent.click(canvas.getByLabelText("Role"));
  await userEvent.click(await within(document.body).findByRole("option", { name }));
  // Radix sets pointer-events: none on <body> while the select is open; wait for it to close.
  await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"));
}

export const Empty: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "Check people" })).toBeDisabled();
  },
};

const dialogOpen = async () => {
  const dialog = await within(document.body).findByRole("dialog");
  // It fades in.
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
};
const sent = () => (upload.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as { seen: string | null });

/** It says what happens to each person, and saves nothing until that is confirmed. */
export const TakesInEveryoneInTheFile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Name,Email\nAda,Ada@Example.org\nGrace,grace@example.org\nAlan,alan@example.org\nAda again,ada@example.org\nNobody,none\n");
    await expect(await canvas.findByText("3 people found in the column “Email”")).toBeVisible();
    await expect(canvas.getByText("1 repeat is left out.")).toBeVisible();
    await expect(canvas.getByText("Line 6: none")).toBeVisible();

    // Nothing goes until a role is chosen.
    await userEvent.click(canvas.getByRole("button", { name: "Check 3 people" }));
    await waitFor(() => expect(canvas.getAllByText("Choose a role.")).not.toHaveLength(0));
    await expect(upload.spy).not.toHaveBeenCalled();

    await chooseRole(canvas, "Mentor");
    await userEvent.click(canvas.getByRole("button", { name: "Check 3 people" }));
    const dialog = await dialogOpen();
    await expect(dialog.getByRole("heading", { name: "Invite 2 people and update 1 account?" })).toBeVisible();
    await expect(dialog.getByText("Alan Ortiz (alan@example.org): Alumni now")).toBeVisible();
    await expect(sent()).toMatchObject([{ emails: ["ada@example.org", "grace@example.org", "alan@example.org"], role: "MENTOR", seen: null }]);

    await userEvent.click(dialog.getByRole("button", { name: "Invite 2 people and update 1 account" }));
    await expect(await canvas.findByText("Mentor was added to their account (1)")).toBeVisible();
    await expect(sent()[1]).toMatchObject({ role: "MENTOR", seen: "abc" });
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Check people" })).toBeDisabled();
  },
};

const mixed: ImportRow[] = [
  { email: "alan@example.org", will: "add", name: "Alan Ortiz", roles: ["MENTOR"], suspended: true, note: "They'll be signed out." },
  { email: "tomas@example.org", will: "nothing", why: "cannot-combine", name: "Tomas Reyes", roles: ["EPL_PARTNER"] },
  { email: "ines@example.org", will: "nothing", why: "admins-only", name: "Ines Duarte", roles: ["MENTOR"] },
  { email: "carla@example.org", will: "nothing", why: "has-role", name: "Carla Diaz", roles: ["STAFF"] },
  { email: "waits@example.org", will: "nothing", why: "invited", roles: ["MENTOR"] },
];

/** Making people staff says what that means first. */
export const Staff: Story = {
  beforeEach: createFetchStub(() => jsonResponse({ rows: mixed, seen: "abc" })).install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Email\nalan@example.org\ntomas@example.org\ncarla@example.org\nwaits@example.org\n");
    await chooseRole(canvas, "Staff");
    await userEvent.click(await canvas.findByRole("button", { name: "Check 4 people" }));
    const dialog = await dialogOpen();
    await expect(dialog.getByText("This makes people staff.")).toBeVisible();
    await expect(dialog.getByText("Alan Ortiz (alan@example.org): Mentor now, stays suspended")).toBeVisible();
    await expect(dialog.getByText("Tomas Reyes (tomas@example.org): EPL Partner")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Update 1 account" })).toBeEnabled();
  },
};

export const NothingToDo: Story = {
  beforeEach: createFetchStub(() => jsonResponse({ rows: [...mixed.slice(2), { email: "noor@example.org", will: "nothing", why: "closed", name: "Noor Haddad", roles: ["FELLOW"] }], seen: "abc" })).install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Email\ncarla@example.org\nwaits@example.org\nnoor@example.org\n");
    await chooseRole(canvas, "Mentor");
    await userEvent.click(await canvas.findByRole("button", { name: "Check 3 people" }));
    const dialog = await dialogOpen();
    await expect(dialog.getByRole("heading", { name: "Nothing to do" })).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Had their account removed, so nothing changes (1)" })).toBeVisible();
    await expect(dialog.queryByRole("button", { name: /Update|Invite/ })).toBeNull();
  },
};

/** The answer to an upload empties the file box, so nobody can put the next file in it until then. */
export const WaitsForTheUpload: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    upload.spy.mockImplementation(() => new Promise<Response>(() => undefined));
    await choose(canvas, "Email\nada@example.org\n");
    await chooseRole(canvas, "Mentor");
    await userEvent.click(await canvas.findByRole("button", { name: "Check 1 person" }));
    await expect(await canvas.findByRole("button", { name: "Checking..." })).toBeDisabled();
    await expect(canvas.getByLabelText("CSV file")).toBeDisabled();
  },
};

export const FileWithNoAddresses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Name,Phone\nAda,555\n");
    await expect(await canvas.findByText(/Put the heading “Email” above their column/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Check people" })).toBeDisabled();
  },
};

export const FellowsUseGitHub: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseRole(canvas, "Fellow");
    await expect(await canvas.findByText("Fellow accounts sign in with GitHub")).toBeVisible();
  },
};

/** An error from the last try goes away when they start again. */
export const StartingAgain: Story = {
  render: (args) => (
    <>
      <ImportForm {...args} />
      <Toaster />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const screen = within(document.body);
    upload.spy.mockImplementation(async () => jsonResponse({ message: "Try again in a moment." }, 500));
    await choose(canvas, "Email\nada@example.org\n");
    await chooseRole(canvas, "Mentor");
    await userEvent.click(await canvas.findByRole("button", { name: "Check 1 person" }));
    await waitFor(() => expect(screen.getByText("We couldn't check this file")).toBeVisible());
    upload.spy.mockImplementation(() => new Promise<Response>(() => undefined));
    await userEvent.click(canvas.getByRole("button", { name: "Check 1 person" }));
    await waitFor(() => expect(screen.queryByText("We couldn't check this file")).toBeNull());
  },
};
