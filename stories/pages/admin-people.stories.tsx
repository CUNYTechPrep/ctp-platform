import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { PeopleView, type PeopleList } from "../../app/admin/people/people-view";
import { Toaster } from "../../components/ui/sonner";
import { EVERY_STAFF_ACCESS } from "../../lib/permissions";

const post = createFetchStub(() => jsonResponse({ ok: true }));
const refused = createFetchStub(() => jsonResponse({ error: "conflict", message: "Their roles changed since you opened this page." }, 409));

const halfway = createFetchStub(() => jsonResponse({ error: "unavailable", message: "The classroom router didn't confirm that key 2b2b2b2b is off. Try again in a minute. The account is still open. Turned off already: key 1a1a1a1a." }, 502));
const pictureLeft = createFetchStub(() => jsonResponse({ ok: true, pictureLeft: true }));

const createdAt = new Date("2027-01-25");
const row = (id: string, name: string, roles: PeopleList["rows"][number]["roles"], status: PeopleList["rows"][number]["status"] = "ACTIVE", keys = 0) => ({ id, name, email: `${id}@example.com`, roles, ...(roles.includes("STAFF") ? EVERY_STAFF_ACCESS : { staffRoles: [], extraPermissions: [] }), status, createdAt, publicId: id, keys, cohorts: ["Spring 2027"], privatePage: roles.includes("FELLOW") ? "AI help" : null });
const rows = [row("carlos", "Carlos Benitez", ["STAFF"]), row("priya", "Priya Nair", ["ALUMNI", "MENTOR"]), row("daniel", "Daniel Park", ["MENTOR"]), row("maya", "Maya Okafor", ["FELLOW"], "ACTIVE", 2), row("ines", "Ines Duarte", ["STAFF"], "ACTIVE", 1), row("tomas", "Tomas Reyes", ["EPL_PARTNER"], "SUSPENDED")];

const meta = {
  title: "Pages/Admin people",
  component: PeopleView,
  args: { list: { total: rows.length, page: 1, pageSize: 50, rows }, q: "", pageCount: 1, myId: "carlos", actor: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS } },
  parameters: { pathname: "/admin/people" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: post.install,
} satisfies Meta<typeof PeopleView>;

export default meta;
type Story = StoryObj<typeof meta>;

const press = async (canvasElement: HTMLElement, button: string) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: button }));
  const dialog = await within(document.body).findByRole("dialog");
  // It fades in.
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
};
const open = (canvasElement: HTMLElement, name: string) => press(canvasElement, `Change the roles of ${name}`);
const openRemove = (canvasElement: HTMLElement, name: string) => press(canvasElement, `Remove the account of ${name}`);
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);

export const Everyone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "View profile of Maya Okafor" })).toHaveAttribute("href", "/people/maya");
    // Only a fellow has a private page.
    await expect(canvas.getAllByRole("link", { name: /^AI help/ }).map((link) => link.getAttribute("href"))).toEqual(["/people/maya/private"]);
  },
};

export const NobodyFound: Story = { args: { list: { total: 0, page: 1, pageSize: 50, rows: [] }, q: "zed" } };

export const AddsARole: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Daniel Park");
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Alumni" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "daniel", from: ["MENTOR"], to: ["MENTOR", "ALUMNI"] }]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** Staff can do a lot, so it asks first. It also says that the person has to sign in again. */
export const MakesSomeoneStaff: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Daniel Park");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Staff" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(dialog.getByRole("heading", { name: "Make Daniel Park staff?" })).toBeVisible();
    await expect(dialog.getByText(/can only sign in with GitHub from now on/)).toBeVisible();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Make them staff" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "daniel", from: ["MENTOR"], to: ["MENTOR", "STAFF"] }]));
  },
};

export const RolesThatDontGoTogether: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Tomas Reyes");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Fellow" }));
    await expect(dialog.getByText(/one account can't have both/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Fellow" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "EPL Partner" }));
    await expect(dialog.getByText("Everyone needs at least one role.")).toBeVisible();
  },
};

/** Nobody can take the role from themselves, so there's always someone left on staff. */
export const YourOwnRoles: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Carlos Benitez");
    await expect(dialog.getByRole("checkbox", { name: "Staff" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Mentor" })).toBeEnabled();
  },
};

export const ChangedMeanwhile: Story = {
  beforeEach: refused.install,
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Priya Nair");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Mentor" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).getByText("Nothing was changed")).toBeVisible());
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** It says who, how many keys, what goes and what stays, and does nothing before the second press. */
export const RemovesAnAccount: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await openRemove(canvasElement, "Maya Okafor");
    await expect(dialog.getByRole("heading", { name: "Remove the account of Maya Okafor?" })).toBeVisible();
    await expect(dialog.getByText("Their 2 router keys are turned off first, for good.")).toBeVisible();
    await expect(dialog.getByText("Their profile, picture and badges are deleted.")).toBeVisible();
    await expect(dialog.queryByText(/They're on staff/)).toBeNull();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Remove account" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "maya" }]));
    await expect(post.spy.mock.calls[0]![0]).toBe("/api/admin/people/remove");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

export const RemoveAsks: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await openRemove(canvasElement, "Daniel Park");
    await expect(dialog.getByText("They have no router keys to turn off.")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(post.spy).not.toHaveBeenCalled();
  },
};

/** Someone else on staff can be removed. Yourself never, so there's always someone left. */
export const RemoveStaff: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button", { name: "Remove the account of Carlos Benitez" })).toBeNull();
    const dialog = await openRemove(canvasElement, "Ines Duarte");
    await expect(dialog.getByText("Their router key is turned off first, for good.")).toBeVisible();
    await expect(dialog.getByText(/Invitations they sent keep working/)).toBeVisible();
  },
};

/** The router didn't confirm a key. The account stays open, and the dialog too. */
export const RouterStopsHalfway: Story = {
  beforeEach: halfway.install,
  play: async ({ canvasElement }) => {
    const dialog = await openRemove(canvasElement, "Maya Okafor");
    await userEvent.click(dialog.getByRole("button", { name: "Remove account" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent("The account is still open. Turned off already: key 1a1a1a1a.");
    await userEvent.click(dialog.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(halfway.spy).toHaveBeenCalledTimes(2));
  },
};

export const PictureFileLeft: Story = {
  beforeEach: pictureLeft.install,
  play: async ({ canvasElement }) => {
    const dialog = await openRemove(canvasElement, "Daniel Park");
    await userEvent.click(dialog.getByRole("button", { name: "Remove account" }));
    await waitFor(() => expect(within(document.body).getByText(/its file couldn't be deleted/)).toBeVisible());
  },
};

/** Removed accounts. Nothing about them can be changed here. */
export const ClosedAccounts: Story = {
  args: { closed: true, list: { total: 1, page: 1, pageSize: 50, rows: [{ ...row("noor", "Noor Haddad", ["FELLOW"], "CLOSED", 1), publicId: null, cohorts: [], privatePage: null }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Closed" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "What's kept of Noor Haddad" })).toHaveAttribute("href", "/admin/people/closed/noor");
    await expect(canvas.queryByRole("button", { name: /roles of|account of/ })).toBeNull();
  },
};

/** An Admin gives someone else a staff role and one more permission. */
export const StaffRoles: Story = {
  args: { list: { total: 1, page: 1, pageSize: 50, rows: [{ ...row("sam", "Sam Ortiz", ["STAFF"]), staffRoles: ["PROGRAM"], extraPermissions: [] }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Program staff")).toBeVisible();
    const dialog = await press(canvasElement, "Staff roles of Sam Ortiz");
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Web dev staff" }));
    await userEvent.click(dialog.getByText("Add single permissions"));
    // It comes with the Program role, so it can't be taken away by itself.
    await expect(dialog.getByRole("checkbox", { name: /^Invite mentors, alumni and partners/ })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Add and remove web dev staff" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "sam", from: { staffRoles: ["PROGRAM"], extraPermissions: [] }, to: { staffRoles: ["PROGRAM", "WEB_DEV"], extraPermissions: ["web_dev.staff"] } }]));
  },
};

/** Nobody can give themselves a staff role, but they can give one up. */
export const MyStaffRoles: Story = {
  args: { actor: { roles: ["STAFF"], staffRoles: ["ADMIN", "WEB_DEV"], extraPermissions: [] }, list: { total: 1, page: 1, pageSize: 50, rows: [{ ...rows[0]!, staffRoles: ["ADMIN", "WEB_DEV"] }] } },
  play: async ({ canvasElement }) => {
    const dialog = await press(canvasElement, "Staff roles of Carlos Benitez");
    await expect(dialog.getByRole("checkbox", { name: "Data science staff" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Web dev staff" })).toBeEnabled();
  },
};

/** Program staff can change what mentors, alumni and partners are, and nothing about fellows or staff. */
export const ProgramStaff: Story = {
  args: { myId: "sam", actor: { roles: ["STAFF"], staffRoles: ["PROGRAM"], extraPermissions: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Remove the account of Daniel Park" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Remove the account of Maya Okafor" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^Staff roles/ })).toBeNull();
    const dialog = await open(canvasElement, "Maya Okafor");
    await expect(dialog.getByRole("checkbox", { name: "Fellow" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Staff" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Mentor" })).toBeEnabled();
  },
};
