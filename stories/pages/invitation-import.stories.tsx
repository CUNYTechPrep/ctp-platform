import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { ImportForm } from "../../app/admin/invitations/import-form";
import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";

const upload = createFetchStub(() =>
  jsonResponse({ invited: ["ada@example.org", "grace@example.org"], hasAccount: ["alan@example.org"], alreadyInvited: [] }, 201),
);

const meta = {
  title: "Pages/Admin invitations from a CSV",
  component: ImportForm,
  args: {
    cohorts: [{ id: "c1", name: "Spring 2027 cohort" }],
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
    await expect(within(canvasElement).getByRole("button", { name: "Invite people" })).toBeDisabled();
  },
};

export const InvitesEveryoneInTheFile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Name,Email\nAda,Ada@Example.org\nGrace,grace@example.org\nAlan,alan@example.org\nAda again,ada@example.org\nNobody,none\n");
    await expect(await canvas.findByText("3 people found in the column “Email”")).toBeVisible();
    await expect(canvas.getByText("1 repeat is left out.")).toBeVisible();
    await expect(canvas.getByText("Line 6: none")).toBeVisible();

    // Nothing goes until a role is chosen.
    await userEvent.click(canvas.getByRole("button", { name: "Invite 3 people" }));
    await waitFor(() => expect(canvas.getAllByText("Choose a role.")).not.toHaveLength(0));
    await expect(upload.spy).not.toHaveBeenCalled();

    await chooseRole(canvas, "Mentor");
    await userEvent.click(canvas.getByRole("button", { name: "Invite 3 people as Mentor" }));
    await expect(await canvas.findByText("2 people invited as Mentor")).toBeVisible();
    await expect(canvas.getByText("alan@example.org")).toBeVisible();
    const [url, init] = upload.spy.mock.calls[0] as unknown as [string, RequestInit];
    await expect(url).toBe("/api/admin/invitations/import");
    await expect(JSON.parse(String(init.body))).toMatchObject({ emails: ["ada@example.org", "grace@example.org", "alan@example.org"], role: "MENTOR" });
    await expect(canvas.getByRole("button", { name: "Invite people" })).toBeDisabled();
  },
};

/** The answer to an upload empties the file box, so nobody can put the next file in it until then. */
export const WaitsForTheUpload: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    upload.spy.mockImplementation(() => new Promise<Response>(() => undefined));
    await choose(canvas, "Email\nada@example.org\n");
    await chooseRole(canvas, "Mentor");
    await userEvent.click(await canvas.findByRole("button", { name: "Invite 1 person as Mentor" }));
    await expect(await canvas.findByRole("button", { name: "Inviting..." })).toBeDisabled();
    await expect(canvas.getByLabelText("CSV file")).toBeDisabled();
  },
};

export const FileWithNoAddresses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await choose(canvas, "Name,Phone\nAda,555\n");
    await expect(await canvas.findByText(/Put the heading “Email” above their column/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Invite people" })).toBeDisabled();
  },
};

export const FellowsUseGitHub: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseRole(canvas, "Fellow");
    await expect(await canvas.findByText("Fellow accounts sign in with GitHub")).toBeVisible();
  },
};
