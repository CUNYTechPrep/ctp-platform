import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { PeopleView, type PeopleList } from "../../app/admin/people/people-view";
import { Toaster } from "../../components/ui/sonner";
import { LAST_ADMIN } from "../../lib/admin/staff-access";
import type { StaffLeaves } from "../../lib/admin/take-off-staff";
import { NO_EXTRAS } from "../../lib/invitations/extras";
import { EVERY_STAFF_ACCESS } from "../../lib/permissions";
import type { Teaching } from "../../lib/teaching";
import { changesOf, pickChange } from "../pick-change";
import type { BatchChoices, BatchPlan } from "../../lib/admin/batch-words";
import type { FilterChoices } from "../../lib/admin/people-search";

const post = createFetchStub(() => jsonResponse({ ok: true }));
const refused = createFetchStub(() => jsonResponse({ error: "conflict", message: "Their roles changed since you opened this page." }, 409));

const halfway = createFetchStub(() => jsonResponse({ error: "unavailable", message: "The classroom router didn't confirm that key 2b2b2b2b is off. Try again in a minute. The account is still open. Turned off already: key 1a1a1a1a." }, 502));
const pictureLeft = createFetchStub(() => jsonResponse({ ok: true, pictureLeft: true }));

const leaves: StaffLeaves = {
  access: { staffRoles: ["WEB_DEV"], extraPermissions: ["people.others"] },
  sections: [{ name: "Friday", cohort: "C12", role: "INSTRUCTOR" }],
  keys: 1,
  accounts: 0,
  stays: { sections: [], keys: 0 },
  invitations: [{ who: "ada@example.org", role: "MENTOR" }, { who: "@example-new-fellow", role: "FELLOW" }],
};
const takesOff = createFetchStub(() => jsonResponse({ ok: true, leaves, seen: "made-up" }));
const staysTa = createFetchStub(() => jsonResponse({ ok: true, leaves: { ...leaves, sections: [], keys: 0, stays: { sections: ["Friday, C12"], keys: 2 } }, seen: "made-up" }));
const lastAdmin = createFetchStub(() => jsonResponse({ error: "conflict", message: LAST_ADMIN }, 409));

const createdAt = new Date("2027-01-25");
const row = (id: string, name: string, roles: PeopleList["rows"][number]["roles"], status: PeopleList["rows"][number]["status"] = "ACTIVE", keys = 0) => ({ id, name, email: `${id}@example.com`, roles, ...(roles.includes("STAFF") ? EVERY_STAFF_ACCESS : { staffRoles: [], extraPermissions: [] }), teaching: { INSTRUCTOR: [], TA: [] } as Teaching, adminsOnly: roles.includes("STAFF"), authenticator: roles.includes("EPL_PARTNER") || id === "daniel", status, createdAt, publicId: id, keys, cohorts: ["C12"], privatePage: roles.includes("FELLOW") ? "AI help" : null });
const rows = [row("carlos", "Carlos Benitez", ["STAFF"]), row("priya", "Priya Nair", ["ALUMNI", "MENTOR"]), row("daniel", "Daniel Park", ["MENTOR"]), row("maya", "Maya Okafor", ["FELLOW"], "ACTIVE", 2), row("ines", "Ines Duarte", ["STAFF"], "ACTIVE", 1), row("tomas", "Tomas Reyes", ["EPL_PARTNER"], "SUSPENDED")];

const meta = {
  title: "Pages/Admin people",
  component: PeopleView,
  args: { list: { total: rows.length, page: 1, pageSize: 50, rows }, filters: { q: "" }, pageCount: 1, myId: "carlos", actor: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS } },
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
const open = (canvasElement: HTMLElement, name: string) => pickChange(canvasElement, name, "Roles");
const openRemove = (canvasElement: HTMLElement, name: string) => pickChange(canvasElement, name, "Remove account");
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);

export const Everyone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/people/maya");
    // It only says how an account is when it isn't active.
    await expect(canvas.queryByText("Active")).toBeNull();
    await expect(canvas.getByText("Suspended")).toBeVisible();
    // Only a fellow has a private page.
    await expect(canvas.getAllByRole("link", { name: /^AI help/ }).map((link) => link.getAttribute("href"))).toEqual(["/fellows/maya"]);
  },
};

const invitation = { id: "inv-1", email: "zed@example.org", githubLogin: null, role: "FELLOW" as const, extras: NO_EXTRAS, status: "pending" as const, works: true, cohort: null, organization: null, invitedBy: "Carlos Benitez", expiresAt: new Date("2027-02-15T00:00:00Z"), acceptedAt: null, revokedAt: null, createdAt };

/** They were invited and haven't signed in, so there's an invitation and no account. */
export const InvitedOnly: Story = {
  args: { list: { total: 0, page: 1, pageSize: 50, rows: [] }, filters: { q: "zed" }, invited: { total: 1, rows: [invitation] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("1 invited, not signed in yet")).toBeVisible();
    await expect(canvas.getByRole("button", { name: /^Revoke/ })).toBeVisible();
    await expect(canvas.getByText("No account yet")).toBeVisible();
  },
};

/** Without a search they stay folded. */
export const SomeInvited: Story = {
  args: { invited: { total: 30, rows: [invitation] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("zed@example.org")).not.toBeVisible();
    await userEvent.click(canvas.getByText("30 invited, not signed in yet"));
    await expect(canvas.getByRole("link", { name: "See all of them" })).toHaveAttribute("href", "/admin/invitations/sent?status=pending");
    await expect(canvas.getByRole("link", { name: "Invite people" })).toHaveAttribute("href", "/admin/invitations");
  },
};

export const NobodyFound: Story = { args: { list: { total: 0, page: 1, pageSize: 50, rows: [] }, filters: { q: "zed" } } };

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
    await expect(dialog.getByRole("button", { name: "Make them staff" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Runs demo night");
    await userEvent.click(dialog.getByRole("button", { name: "Make them staff" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "daniel", from: ["MENTOR"], to: ["MENTOR", "STAFF"], note: "Runs demo night" }]));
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

/** Only for whoever has an app connected, and only an Admin has the button. */
export const ResetsAnAuthenticatorApp: Story = {
  play: async ({ canvasElement }) => {
    for (const name of ["Daniel Park", "Tomas Reyes"]) await expect(await changesOf(canvasElement, name)).toContain("Reset app");
    await expect(await changesOf(canvasElement, "Maya Okafor")).not.toContain("Reset app");
    const dialog = await pickChange(canvasElement, "Daniel Park", "Reset app");
    await waitFor(() => expect(dialog.getByText("They're signed out everywhere.")).toBeVisible());
    // It scrolls when the screen is lower than it is.
    await expect(getComputedStyle(within(document.body).getByRole("dialog")).overflowY).toBe("auto");
    await expect(dialog.getByRole("button", { name: "Reset it" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Lost phone");
    await userEvent.click(dialog.getByRole("button", { name: "Reset it" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "daniel", note: "Lost phone" }]));
    await expect(post.spy.mock.calls[0]![0]).toBe("/api/admin/people/authenticator");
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
    await expect(dialog.getByRole("button", { name: "Remove account" })).toBeDisabled();
    await expect(dialog.getByRole("textbox", { name: "Why?" })).toHaveAccessibleDescription(/Leave out health and other private details/);
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Asked us to");
    await userEvent.click(dialog.getByRole("button", { name: "Remove account" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "maya", note: "Asked us to" }]));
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
    await expect(await changesOf(canvasElement, "Carlos Benitez")).not.toContain("Remove account");
    const dialog = await openRemove(canvasElement, "Ines Duarte");
    await expect(dialog.getByText("Their router key is turned off first, for good.")).toBeVisible();
    await expect(dialog.getByText(/open invitations they sent stop working/)).toBeVisible();
  },
};

/** The Staff role isn't all they have, so it shows the rest before anything goes. */
export const TakesSomeoneOffStaff: Story = {
  beforeEach: takesOff.install,
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Ines Duarte");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Staff" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Mentor" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("heading", { name: "Take Ines Duarte off staff?" })).toBeVisible();
    await expect(dialog.getByText("Staff roles: Web dev staff, with 1 more permission.")).toBeVisible();
    await expect(dialog.getByText("Friday, C12 (Instructor)")).toBeVisible();
    await expect(dialog.getByText("1 router key, turned off for good.")).toBeVisible();
    await expect(dialog.getByText("ada@example.org (Mentor)")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Take off staff" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Left in June");
    await userEvent.click(dialog.getByRole("button", { name: "Take off staff" }));
    const change = { userId: "ines", from: ["STAFF"], to: ["MENTOR"] };
    await waitFor(() => expect((takesOff.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown)).toEqual([{ ...change, seen: null }, { ...change, seen: "made-up", note: "Left in June" }]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

/** They stay a TA, so their keys go on working, for the models that everyone has. */
export const TakesATaOffStaff: Story = {
  args: { list: { total: 1, page: 1, pageSize: 50, rows: [row("ines", "Ines Duarte", ["STAFF", "TA"], "ACTIVE", 2)] } },
  beforeEach: staysTa.install,
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Ines Duarte");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Staff" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("heading", { name: "Take Ines Duarte off staff?" })).toBeVisible();
    await expect(dialog.getByText("No router key.")).toBeVisible();
    await expect(dialog.getByText(/^2 router keys of their own, with the limits they have now\./)).toHaveTextContent("separate limits");
    await expect(dialog.getByText(/stop working for every model except Coding, Text, and Summaries/)).toBeVisible();
  },
};

/** They're the last Admin, for example. The dialog stays, and nothing was changed. */
export const CantTakeThemOffStaff: Story = {
  beforeEach: lastAdmin.install,
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Ines Duarte");
    await userEvent.click(dialog.getByRole("checkbox", { name: "Staff" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Mentor" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(within(document.body).getByText(/There has to be an Admin/)).toBeVisible());
    await expect(dialog.getByRole("heading", { name: "Roles of Ines Duarte" })).toBeVisible();
  },
};

/** The router didn't confirm a key. The account stays open, and the dialog too. */
export const RouterStopsHalfway: Story = {
  beforeEach: halfway.install,
  play: async ({ canvasElement }) => {
    const dialog = await openRemove(canvasElement, "Maya Okafor");
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Asked us to");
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
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Asked us to");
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
    await expect(canvas.queryByRole("button", { name: /^Change/ })).toBeNull();
  },
};

/** An Admin changes what someone else can do. It shows what they get and what goes away, and asks why. */
export const StaffRoles: Story = {
  args: { list: { total: 1, page: 1, pageSize: 50, rows: [{ ...row("sam", "Sam Ortiz", ["STAFF"]), staffRoles: ["PROGRAM"], extraPermissions: [] }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Program staff")).toBeVisible();
    const dialog = await pickChange(canvasElement, "Sam Ortiz", "Staff roles");
    await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Web dev staff" }));
    await userEvent.click(dialog.getByText("Add single permissions"));
    // It comes with the Program role, so it can't be taken away by itself.
    await expect(dialog.getByRole("checkbox", { name: /^Invite mentors, alumni and partners/ })).toBeDisabled();
    await userEvent.click(dialog.getByRole("checkbox", { name: "Manage web dev staff, instructors and TAs" }));
    await userEvent.click(dialog.getByRole("checkbox", { name: "Program staff" }));
    await userEvent.click(dialog.getByRole("button", { name: "Continue" }));
    await expect(dialog.getByRole("heading", { name: "Change what Sam Ortiz can do?" })).toBeVisible();
    await expect(dialog.getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Web dev staff", "Manage web dev staff, instructors and TAs", "Program staff"]);
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Takes over from Ines");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "sam", from: { staffRoles: ["PROGRAM"], extraPermissions: [] }, to: { staffRoles: ["WEB_DEV"], extraPermissions: ["web_dev.staff"] }, note: "Takes over from Ines" }]));
  },
};

/** Nobody can give themselves a staff role, but they can give one up. */
export const MyStaffRoles: Story = {
  args: { actor: { roles: ["STAFF"], staffRoles: ["ADMIN", "WEB_DEV"], extraPermissions: [] }, list: { total: 1, page: 1, pageSize: 50, rows: [{ ...rows[0]!, staffRoles: ["ADMIN", "WEB_DEV"] }] } },
  play: async ({ canvasElement }) => {
    const dialog = await pickChange(canvasElement, "Carlos Benitez", "Staff roles");
    await expect(dialog.getByRole("checkbox", { name: "Data science staff" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Web dev staff" })).toBeEnabled();
  },
};

/** Program staff can change what mentors, alumni and partners are, and nothing about fellows or staff. */
export const ProgramStaff: Story = {
  args: { myId: "sam", list: { total: rows.length, page: 1, pageSize: 50, rows: rows.map((each) => ({ ...each, adminsOnly: each.adminsOnly || each.id === "priya" })) }, actor: { roles: ["STAFF"], staffRoles: ["PROGRAM"], extraPermissions: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await changesOf(canvasElement, "Daniel Park")).toEqual(["Roles", "Remove account"]);
    await expect(await changesOf(canvasElement, "Maya Okafor")).toEqual(["Roles"]);
    // This mentor is a TA now, so an Admin has to do it.
    await expect(canvas.queryByRole("button", { name: "Change Priya Nair" })).toBeNull();
    const dialog = await open(canvasElement, "Maya Okafor");
    await expect(dialog.getByRole("checkbox", { name: "Fellow" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Staff" })).toBeDisabled();
    await expect(dialog.getByRole("checkbox", { name: "Mentor" })).toBeEnabled();
  },
};

/** Web dev staff make someone a TA of their own track. The other track stays as it is. */
export const Teaches: Story = {
  args: { myId: "sam", actor: { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: ["web_dev.staff"] }, list: { total: 1, page: 1, pageSize: 50, rows: [{ ...row("daniel", "Daniel Park", ["MENTOR", "INSTRUCTOR"]), teaching: { INSTRUCTOR: ["DATA_SCIENCE"], TA: [] } }] } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Data science instructor")).toBeVisible();
    const dialog = await pickChange(canvasElement, "Daniel Park", "Teaching");
    await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
    await expect(within(dialog.getByRole("group", { name: "Instructor" })).getByRole("checkbox", { name: "Data science" })).toBeDisabled();
    await userEvent.click(within(dialog.getByRole("group", { name: "TA" })).getByRole("checkbox", { name: "Web dev" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "daniel", from: { INSTRUCTOR: ["DATA_SCIENCE"], TA: [] }, to: { INSTRUCTOR: ["DATA_SCIENCE"], TA: ["WEB_DEV"] } }]));
  },
};

// Several people at once

const batch: BatchChoices = {
  backends: [
    { id: "anthropic:main", name: "Main Anthropic account", why: null },
    { id: "anthropic:second", name: "Second account", why: null },
    { id: "anthropic:example", name: "Example account", why: "It needs an owner first." },
  ],
  models: true,
  tracks: ["WEB_DEV", "DATA_SCIENCE"],
  term: "FALL",
  teams: [{ id: "owls", name: "Night Owls", semester: "C12, Fall" }],
  teaching: ["WEB_DEV"],
};
const choices: FilterChoices = {
  role: [{ value: "FELLOW", label: "Fellow" }, { value: "STAFF", label: "Staff" }],
  track: [{ value: "WEB_DEV", label: "Web dev" }, { value: "DATA_SCIENCE", label: "Data science" }, { value: "none", label: "Not decided yet" }],
  team: [{ value: "none", label: "No team" }, { value: "owls", label: "Night Owls", group: "C12, Fall" }],
  cohort: [{ value: "c12", label: "C12" }],
  section: [{ value: "friday", label: "Friday 3:00 PM", group: "C12, Fall" }],
  staff: [{ value: "ADMIN", label: "Admin" }],
  can: [{ value: "billing.view", label: "See the billing report: what Workers AI and the calls to Anthropic cost" }],
  key: [{ value: "yes", label: "Has a key" }, { value: "no", label: "No key" }],
  backend: [{ value: "anthropic:main", label: "Main Anthropic account" }],
};
const plan = (id: string, name: string, skip: string | null = null, now: string | null = "The usual ones"): BatchPlan => ({ id, name, now, skip });
const looked = [plan("maya", "Maya Okafor"), plan("priya", "Priya Nair", "They have no key of their own that works.", null)];
const batchPost = createFetchStub(() => jsonResponse({ ok: true, people: looked }));
const tooMuch = createFetchStub(() => jsonResponse({ error: "conflict", message: "All keys together could spend more than there is, so this can't be done.", people: looked, over: [{ backend: "anthropic:second", name: "Second account", kind: "over", keysTotal: 65, limit: 60, withFailover: 60, over: 5 }] }, 409));
// Someone else changed one of them between the look and the save.
const someLeft = createFetchStub(() => jsonResponse({ ok: true, people: [plan("maya", "Maya Okafor", null, "No team"), plan("priya", "Priya Nair", someLeft.spy.mock.calls.length > 1 ? "They're on it already." : null, "No team")] }));
const batchSent = () => (batchPost.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);

/** Each person is a block. A tap opens their profile, and the checkbox and the button are on top of that. */
export const OnAPhone: Story = {
  args: { batch, choices },
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole("row", { name: /Maya Okafor/ });
    row.scrollIntoView({ block: "center" });
    const box = row.getBoundingClientRect();
    await expect(document.elementFromPoint(box.right - 6, box.bottom - 6)).toBe(within(row).getByRole("link", { name: "Maya Okafor" }));
    await userEvent.click(within(row).getByRole("checkbox", { name: "Pick Maya Okafor" }));
    await expect(within(row).getByRole("checkbox", { name: "Pick Maya Okafor" })).toBeChecked();
    await expect(await changesOf(canvasElement, "Maya Okafor")).toEqual(["Roles", "Teaching", "Remove account"]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};
const pickBackend = async (dialog: ReturnType<typeof within>) => {
  await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Model backend" }), "Second account");
  await userEvent.click(dialog.getByRole("button", { name: /^Look at/ }));
};

export const Filters: Story = {
  args: { choices, filters: { q: "", track: "DATA_SCIENCE", can: "billing.view" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("combobox", { name: "Track this semester" })).toHaveDisplayValue("Data science");
    // One of the others is in use, so they're open.
    await expect(canvas.getByRole("combobox", { name: "Permission" })).toBeVisible();
    await expect(canvas.getByText("6 accounts with these filters, newest first.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/admin/people");
    // Without anything to change, there's nothing to tick.
    await expect(canvas.queryByRole("checkbox")).toBeNull();
  },
};

export const PutsSeveralOnABackend: Story = {
  args: { batch, choices },
  beforeEach: batchPost.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Model backend" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Maya Okafor" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Priya Nair" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("2 picked");
    const dialog = await press(canvasElement, "Model backend");
    await expect(dialog.getByText(/Example account can't be picked/)).toBeVisible();
    await expect(dialog.getByRole("option", { name: "Example account" })).toBeDisabled();
    await pickBackend(dialog);
    await expect(await dialog.findByText("1 person would change: Second account.")).toBeInTheDocument();
    await expect(within(dialog.getByRole("group", { name: "Stays as it is" })).getByText(/no key of their own/)).toBeInTheDocument();
    await userEvent.type(dialog.getByRole("textbox"), "A made-up reason");
    await userEvent.click(dialog.getByRole("button", { name: "Change 1 person" }));
    await waitFor(() => expect(batchSent()).toEqual([
      ["/api/admin/people/batch?check=1", { what: "backend", people: { ids: ["maya", "priya"] }, backend: "anthropic:second" }],
      // Only who was shown as changing.
      ["/api/admin/people/batch", { what: "backend", people: { ids: ["maya"] }, backend: "anthropic:second", note: "A made-up reason" }],
    ]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(canvas.getByText("Nobody picked")).toBeInTheDocument();
  },
};

export const MakesSeveralATa: Story = {
  args: { batch, choices },
  beforeEach: batchPost.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Maya Okafor" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Priya Nair" }));
    const dialog = await press(canvasElement, "Teaching");
    // Only the track whose staff they manage.
    await expect(within(dialog.getByRole("combobox", { name: "Teaching" })).getAllByRole("option").map(({ textContent }) => textContent)).toEqual(["Pick one", "Web dev instructor", "Web dev TA"]);
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Teaching" }), "Web dev TA");
    await userEvent.click(dialog.getByRole("button", { name: "Look at 2 people" }));
    await expect(await dialog.findByText("1 person would change: web dev TA.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Change 1 person" }));
    await waitFor(() => expect(batchSent()).toEqual([
      ["/api/admin/people/batch?check=1", { what: "teaching", people: { ids: ["maya", "priya"] }, role: "TA", track: "WEB_DEV", add: true }],
      ["/api/admin/people/batch", { what: "teaching", people: { ids: ["maya"] }, role: "TA", track: "WEB_DEV", add: true }],
    ]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

export const GivesSeveralAModel: Story = {
  args: { batch, choices },
  beforeEach: batchPost.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Maya Okafor" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Priya Nair" }));
    const dialog = await press(canvasElement, "Models");
    await expect(dialog.getByRole("button", { name: "Look at 2 people" })).toBeDisabled();
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Speech" }), "Give");
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Text" }), "Take away");
    await userEvent.click(dialog.getByRole("button", { name: "Look at 2 people" }));
    await expect(await dialog.findByText("1 person would change: give Speech; take away Text.")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Change 1 person" }));
    await waitFor(() => expect(batchSent()).toEqual([
      ["/api/admin/people/batch?check=1", { what: "models", people: { ids: ["maya", "priya"] }, give: ["speak"], take: ["generate"] }],
      ["/api/admin/people/batch", { what: "models", people: { ids: ["maya"] }, give: ["speak"], take: ["generate"], note: "" }],
    ]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

export const PicksEveryoneWhoMatches: Story = {
  args: { batch, choices, list: { total: 87, page: 1, pageSize: 50, rows }, filters: { q: "", track: "DATA_SCIENCE" }, pageCount: 2 },
  tags: ["!design-system"],
  beforeEach: batchPost.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Pick all 87" }));
    await expect(canvas.getByRole("checkbox", { name: "Pick Daniel Park" })).toBeChecked();
    const dialog = await press(canvasElement, "Track");
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Semester" }), "Spring");
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Track" }), "Data science");
    await userEvent.click(dialog.getByRole("button", { name: "Look at 87 people" }));
    await waitFor(() => expect(batchSent()).toEqual([["/api/admin/people/batch?check=1", { what: "track", people: { filters: { q: "", track: "DATA_SCIENCE" } }, term: "SPRING", track: "DATA_SCIENCE" }]]));
    await userEvent.click(await dialog.findByRole("button", { name: "Back" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    // Taking one away leaves the rest of this page.
    await waitFor(() => expect(getComputedStyle(document.body).pointerEvents).not.toBe("none"));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Pick Daniel Park" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("5 picked");
  },
};

export const TheyDontFitTogether: Story = {
  args: { batch },
  beforeEach: tooMuch.install,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("checkbox", { name: "Everyone here" }));
    const dialog = await press(canvasElement, "Model backend");
    await pickBackend(dialog);
    await expect(await dialog.findByText(/that's \$5.00 too much/)).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: /^Change/ })).toBeNull();
  },
};

export const SomeDidNotChange: Story = {
  args: { batch },
  beforeEach: someLeft.install,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("checkbox", { name: "Everyone here" }));
    const dialog = await press(canvasElement, "Team");
    await userEvent.selectOptions(dialog.getByRole("combobox", { name: "Team" }), "Night Owls (C12, Fall)");
    await userEvent.click(dialog.getByRole("button", { name: /^Look at/ }));
    await userEvent.click(await dialog.findByRole("button", { name: "Change 2 people" }));
    await expect(await dialog.findByText("Changed 1 of 2 people.")).toBeInTheDocument();
    await expect(within(dialog.getByRole("group", { name: "Not changed" })).getByText("Priya Nair")).toBeInTheDocument();
  },
};
