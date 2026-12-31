import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { EVERY_STAFF_ACCESS } from "../../lib/permissions";
import { TrackStaffView } from "../../app/admin/tracks/[track]/track-staff-view";
import type { Teacher, TrackTeaching } from "../../lib/admin/teaching";
import type { Teaching } from "../../lib/teaching";
import { trackStaff, type StaffPerson } from "../../lib/admin/staff-service";

const post = createFetchStub(() => jsonResponse({ ok: true }));
const person = (id: string, name: string, staffRoles: StaffPerson["staffRoles"]): StaffPerson => ({ id, name, email: `${id}@example.com`, staffRoles, extraPermissions: [] });
const everyone = [person("carlos", "Carlos Benitez", ["ADMIN", "WEB_DEV"]), person("sam", "Sam Ortiz", ["WEB_DEV"]), person("lee", "Lee Tran", ["DATA_SCIENCE"])];

const teacher = (id: string, name: string, teaching: Teaching, sections: string[]): Teacher => ({ id, name, email: `${id}@example.com`, teaching, sections });
const teaching: TrackTeaching = {
  INSTRUCTOR: [teacher("ines", "Ines Duarte", { INSTRUCTOR: ["WEB_DEV"], TA: [] }, ["Friday 3:00 PM", "Tuesday 6:30 PM"])],
  TA: [teacher("jonah", "Jonah Weiss", { INSTRUCTOR: [], TA: ["WEB_DEV"] }, [])],
  waiting: [{ ...teacher("ada", "Ada Moss", { INSTRUCTOR: [], TA: [] }, ["Tuesday 6:30 PM"]), role: "TA" }],
};

const meta = {
  title: "Pages/Track staff",
  component: TrackStaffView,
  args: { track: "WEB_DEV", people: trackStaff(everyone, "WEB_DEV"), teaching, myId: "carlos", actor: { roles: ["STAFF"], ...EVERY_STAFF_ACCESS }, mayChange: true },
  parameters: { pathname: "/admin/tracks/web-dev" },
  beforeEach: post.install,
} satisfies Meta<typeof TrackStaffView>;

export default meta;
type Story = StoryObj<typeof meta>;

const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);

export const Remove: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Remove Sam Ortiz" }));
    const dialog = await within(document.body).findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Why?" }), "Left the program");
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "sam", from: { staffRoles: ["WEB_DEV"], extraPermissions: [] }, to: { staffRoles: [], extraPermissions: [] }, note: "Left the program" }]));
  },
};

export const Add: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Add" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("combobox", { name: "Someone on staff" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: /Lee Tran/ }));
    // The page is hidden from screen readers until the list has closed.
    await userEvent.type(await canvas.findByRole("textbox", { name: "Why?" }), "Teaches both tracks");
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "lee", from: { staffRoles: ["DATA_SCIENCE"], extraPermissions: [] }, to: { staffRoles: ["WEB_DEV", "DATA_SCIENCE"], extraPermissions: [] }, note: "Teaches both tracks" }]));
  },
};

/** The staff of the other track can look and change nothing. */
export const OnlyLooking: Story = {
  args: { track: "DATA_SCIENCE", people: trackStaff(everyone, "DATA_SCIENCE"), teaching: { INSTRUCTOR: [], TA: [], waiting: [] }, myId: "sam", actor: { roles: ["STAFF"], staffRoles: ["WEB_DEV"], extraPermissions: [] }, mayChange: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Data science staff and teachers", level: 1 })).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
    // The way to what they may open: they can't invite anyone.
    await expect(within(canvas.getByRole("navigation", { name: "People" })).getAllByRole("link").map(({ textContent }) => textContent)).toEqual(["Accounts", "Staff and teachers"]);
  },
};

/** Someone in the sections file gets the role that makes their place count. */
export const MakeTa: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Make TA.*Ada Moss$/ }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Make Ada Moss web dev TA?" });
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(within(dialog).getByRole("button", { name: "Make TA" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "ada", from: { INSTRUCTOR: [], TA: [] }, to: { INSTRUCTOR: [], TA: ["WEB_DEV"] } }]));
  },
};
