import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { CohortView } from "../../app/admin/cohorts/[slug]/cohort-view";
import { FinishView } from "../../app/admin/cohorts/[slug]/finish/finish-view";
import { CohortOthersView } from "../../app/admin/cohorts/[slug]/mentors-and-staff/others-view";
import { CohortPartnersView } from "../../app/admin/cohorts/[slug]/partners/partners-view";
import { CohortsView } from "../../app/admin/cohorts/cohorts-view";
import type { Closing, ClosingKey } from "../../lib/cohorts/close";
import type { CohortMember, CohortPage, CohortRow } from "../../lib/cohorts/service";
import type { StaffRole, Who } from "../../lib/permissions";
import { changesOf, pickChange } from "../pick-change";

const post = createFetchStub(() => jsonResponse({ ok: true, slug: "c13" }));
const meta = { title: "Pages/Cohorts", parameters: { pathname: "/admin/cohorts" }, beforeEach: post.install } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const staff = (...staffRoles: StaffRole[]): Who => ({ roles: ["STAFF"], staffRoles, extraPermissions: [] });
const person = (id: string, name: string) => ({ id, name, email: `${id}@example.com` });
const member = (id: string, name: string, more: Partial<CohortMember> = {}): CohortMember => ({ ...person(id, name), publicId: null, tracks: { FALL: null, SPRING: null }, alum: false, notFinishing: null, adminsOnly: false, dropped: null, keys: 0, keepsKeys: false, ...more });
const cohort: CohortPage = {
  id: "c12", slug: "c12", name: "C12", startsOn: "2026-08-31", endsOn: "2027-05-14", semesters: [{ term: "FALL", startsOn: "2026-08-31", endsOn: "2026-12-18", past: true }, { term: "SPRING", startsOn: "2027-01-25", endsOn: "2027-05-14", past: false }], running: "SPRING", when: "now", canFinish: false,
  members: [member("ana", "Ana Lima"), member("ben", "Ben Cole"), member("maya", "Maya Okafor", { tracks: { FALL: null, SPRING: "WEB_DEV" }, keys: 2, publicId: "5b0c6f0e-3d1a-4c57-9a52-0f6a2d7e8b11" }), member("lee", "Lee Tran", { tracks: { FALL: "WEB_DEV", SPRING: "DATA_SCIENCE" } }), member("sam", "Sam Ortiz", { tracks: { FALL: null, SPRING: "DATA_SCIENCE" }, adminsOnly: true, notFinishing: "admins-only" })],
  others: [{ ...person("daniel", "Daniel Park"), role: "MENTOR", removable: true }, { ...person("carlos", "Carlos Benitez"), role: "STAFF", removable: false }],
  partners: [{ ...person("tomas", "Tomas Reyes"), keys: 2 }],
  addable: { people: [person("priya", "Priya Nair"), person("cy", "Cy Park")], partners: [person("rosa", "Rosa Vega")], mentors: [person("mina", "Mina Cho")], staff: [person("wes", "Wes Hall")] },
};
const over: CohortPage = { ...cohort, name: "C11", when: "over", canFinish: true, startsOn: "2025-09-02", endsOn: "2026-05-15", semesters: [{ term: "FALL", startsOn: "2025-09-02", endsOn: "2025-12-19", past: true }, { term: "SPRING", startsOn: "2026-01-26", endsOn: "2026-05-15", past: false }], members: [...cohort.members, member("omar", "Omar Haddad", { alum: true, notFinishing: "alum", tracks: { FALL: null, SPRING: "WEB_DEV" } }), member("ida", "Ida Berg", { notFinishing: "other-cohort" })] };
const NO_KEYS: Closing = { router: "ok", keys: [], paused: 0, resuming: 0 };
const key = (routerId: string, userId: string | null, owner: string, more: Partial<ClosingKey> = {}): ClosingKey => ({ routerId, name: `models-${routerId}`, kind: "MODELS", userId, owner, fellow: true, stays: null, ...more });
const closing: Closing = {
  router: "ok",
  paused: 0,
  resuming: 0,
  keys: [key("1", "ana", "Ana Lima", { kind: "CODE", name: "code-1" }), key("2", "ben", "Ben Cole"), key("3", "maya", "Maya Okafor"), key("4", null, "Night Owls", { fellow: false, stays: "team" }), key("5", "omar", "Omar Haddad", { fellow: false })],
};
const rows: CohortRow[] = [
  { slug: "c12", name: "C12", startsOn: "2026-08-31", endsOn: "2027-05-14", when: "now", people: 63, term: "SPRING", tracks: { WEB_DEV: 34, DATA_SCIENCE: 26 }, noTrack: 3, partners: 1 },
  { slug: "c11", name: "C11", startsOn: "2025-09-02", endsOn: "2026-05-15", when: "over", people: 8, term: "SPRING", tracks: { WEB_DEV: 5, DATA_SCIENCE: 3 }, noTrack: 0, partners: 0 },
];
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => [url, JSON.parse(String(init.body)) as unknown]);
const dialog = async () => {
  const found = await within(document.body).findByRole("dialog");
  await waitFor(() => expect(found).toBeVisible());
  return within(found);
};

export const Every: Story = {
  render: () => <CohortsView cohorts={rows} manages />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "C12" })).toHaveAttribute("href", "/admin/cohorts/c12");
    await userEvent.click(canvas.getByRole("button", { name: "Add a cohort" }));
    const form = await dialog();
    await userEvent.type(form.getByRole("textbox", { name: "Name" }), "C13");
    const [fall, spring] = [within(form.getByRole("group", { name: "Fall" })), within(form.getByRole("group", { name: "Spring" }))];
    await fireEvent.change(fall.getByLabelText("First day"), { target: { value: "2027-08-30" } });
    await fireEvent.change(spring.getByLabelText("First day"), { target: { value: "2027-01-24" } });
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(spring.getByLabelText("First day")).toHaveAccessibleDescription("Spring has to come after fall.");
    await expect(sent()).toEqual([]);
    await fireEvent.change(spring.getByLabelText("First day"), { target: { value: "2028-01-24" } });
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts", { id: null, name: "C13", fallStartsOn: "2027-08-30", fallEndsOn: "", springStartsOn: "2028-01-24", springEndsOn: "" }]]));
  },
};

export const None: Story = { render: () => <CohortsView cohorts={[]} manages={false} /> };

/** Someone who looks after cohorts sees who has no track, and leaves tracks to their staff. */
export const Manager: Story = {
  render: () => <CohortView cohort={cohort} term="SPRING" actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Not decided yet (2)", "Web dev (1)", "Data science (2)"]);
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    // Only an Admin can take a TA out.
    await expect(canvas.queryByRole("button", { name: "Change Sam Ortiz" })).toBeNull();
    const box = canvas.getByRole("combobox", { name: "Add someone" });
    await userEvent.type(box, "priya");
    await userEvent.click(await canvas.findByRole("option", { name: "Priya Nair, priya@example.com" }));
    await userEvent.click(canvas.getByRole("button", { name: "Add to the cohort" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/members", { cohortId: "c12", userId: "priya", as: "MEMBER", member: true }]]));
    await waitFor(() => expect(box).toHaveValue(""));
    const menu = within(canvas.getAllByRole("navigation", { name: "C12" })[0]!);
    await expect(menu.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Fellows", "/admin/cohorts/c12?semester=spring"],
      ["Teams", "/admin/cohorts/c12/teams?semester=spring"],
      ["EPL partners", "/admin/cohorts/c12/partners"],
      ["Mentors and staff", "/admin/cohorts/c12/mentors-and-staff"],
      ["Finish the cohort", "/admin/cohorts/c12/finish"],
    ]);
    await expect(menu.getByRole("link", { name: "Fellows" })).toHaveAttribute("aria-current", "page");
  },
};

/** Mentors by whoever looks after cohorts, and staff by an Admin. */
export const MentorsAndStaff: Story = {
  render: () => <CohortOthersView cohort={cohort} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Only an Admin can add staff.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Remove Carlos Benitez" })).toBeNull();
    await userEvent.type(canvas.getByRole("combobox", { name: "Add a mentor" }), "mina");
    await userEvent.click(await canvas.findByRole("option", { name: "Mina Cho, mina@example.com" }));
    await userEvent.click(canvas.getByRole("button", { name: "Add this mentor" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/members", { cohortId: "c12", userId: "mina", as: "MENTOR", member: true }]]));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Daniel Park" }));
    await userEvent.click((await dialog()).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(sent()[1]).toEqual(["/api/admin/cohorts/members", { cohortId: "c12", userId: "daniel", as: "MENTOR", member: false }]));
  },
};

/** An Admin adds staff too, and the section is there when nobody is in it. */
export const NoMentorsYet: Story = {
  render: () => <CohortOthersView cohort={{ ...cohort, others: [] }} actor={staff("ADMIN")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No mentor or staff is in this cohort yet.")).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Add staff" })).toBeVisible();
  },
};

/** The same people in fall. Lee switched from web dev to data science. */
export const Fall: Story = {
  render: () => <CohortView cohort={cohort} term="FALL" actor={staff("DATA_SCIENCE")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["No track for fall yet (4)", "Web dev (1)"]);
    await expect(canvas.getAllByText("Spring: Data science")).toHaveLength(2);
    await expect(canvas.getAllByText("Spring: Not decided yet")).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: "Spring, now" })).toHaveAttribute("href", "/admin/cohorts/c12?semester=spring");
    await expect(canvas.getByRole("link", { name: "Fall" })).toHaveAttribute("aria-current", "page");
  },
};

/** The staff of a track put people in it and take them out, and see the rest. */
export const TrackStaff: Story = {
  render: () => <CohortView cohort={{ ...cohort, others: cohort.others.map((one) => ({ ...one, removable: false })) }} term="SPRING" actor={staff("WEB_DEV")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Finish the cohort" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /Remove|Edit|Add|alumni/ })).toBeNull();
    // Data science isn't theirs.
    await expect(canvas.queryByRole("checkbox", { name: "Lee Tran" })).toBeNull();
    const put = canvas.getByRole("button", { name: "Put in Web dev" });
    await expect(put).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Everyone in Not decided yet" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Ben Cole" }));
    await userEvent.click(put);
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/track", { cohortId: "c12", term: "SPRING", userIds: ["ana"], from: null, to: "WEB_DEV" }]]));
    // Whoever has a track is asked about first, and can be left where they are.
    const out = canvas.getByRole("button", { name: "Take out of Web dev" });
    await expect(out).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Maya Okafor" }));
    await userEvent.click(out);
    const ask = within(await within(document.body).findByRole("dialog", { name: "Take Maya Okafor out of Web dev?" }));
    await expect(sent()).toHaveLength(1);
    await userEvent.type(ask.getByRole("textbox", { name: "Why? You can leave this empty" }), "Wrong list");
    await userEvent.click(ask.getByRole("button", { name: "Take out" }));
    await waitFor(() => expect(sent()[1]).toEqual(["/api/admin/cohorts/track", { cohortId: "c12", term: "SPRING", userIds: ["maya"], from: "WEB_DEV", to: null, note: "Wrong list" }]));
  },
};

/** Spring tracks are decided in January. The page can show only the fellows without one, and a CSV file can set them. */
export const OnlyUndecided: Story = {
  render: () => <CohortView cohort={{ ...cohort, running: "FALL" }} term="SPRING" onlyUndecided actor={staff("WEB_DEV", "DATA_SCIENCE")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Not decided yet (2)" })).toHaveAttribute("aria-current", "page");
    await expect(canvas.getByRole("link", { name: "Everyone (5)" })).toHaveAttribute("href", "/admin/cohorts/c12?semester=spring");
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Not decided yet (2)"]);
    await userEvent.click(canvas.getByRole("button", { name: "Use a CSV file" }));
    const ask = await dialog();
    const file = ask.getByLabelText("CSV file");
    await userEvent.upload(file, new File(["Name\nAna"], "names.csv", { type: "text/csv" }));
    await expect(await ask.findByText("The file needs a column called Email and one called Track.")).toBeInTheDocument();
    await userEvent.upload(file, new File(["Email,Track\nana@example.com,Web dev\nben@example.com,Data science\nmaya@example.com,Web dev\n"], "tracks.csv", { type: "text/csv" }));
    await expect(await ask.findByText("Line 4, maya@example.com: They aren't on this list")).toBeInTheDocument();
    await userEvent.click(ask.getByRole("button", { name: "Set the track of 2 fellows" }));
    await waitFor(() => expect(sent().map(([, change]) => change)).toEqual([{ cohortId: "c12", term: "SPRING", userIds: ["ana"], from: null, to: "WEB_DEV" }, { cohortId: "c12", term: "SPRING", userIds: ["ben"], from: null, to: "DATA_SCIENCE" }]));
  },
};

/** Without spring's first day the switch never comes, so the page says it. */
export const NoSpringDate: Story = {
  render: () => <CohortView cohort={{ ...cohort, running: "FALL", semesters: cohort.semesters.map((one) => (one.term === "SPRING" ? { ...one, startsOn: null } : one)) }} term="FALL" actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("note")).toHaveTextContent(/^Spring has no first day yet.*Press Edit to set it\.$/);
  },
};

/** Keys that stay on a partner's account are said before the partner goes. */
export const RemovePartner: Story = {
  render: () => <CohortPartnersView cohort={cohort} actor={staff("ADMIN")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Remove Tomas Reyes" }));
    const ask = await dialog();
    await expect(ask.getByText(/2 keys of its fellows still use a backend they own/)).toBeVisible();
    await userEvent.click(ask.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/partners", { cohortId: "c12", userId: "tomas", partner: false }]]));
  },
};

/** What a drop does is said before, and someone who was dropped is on their own list. */
export const Drop: Story = {
  render: () => <CohortView cohort={{ ...cohort, members: [...cohort.members, member("nia", "Nia Brooks", { tracks: { FALL: null, SPRING: "DATA_SCIENCE" }, dropped: { at: new Date("2027-02-19T17:00:00Z"), by: "Carlos Benitez" }, notFinishing: "dropped" })] }} term="SPRING" actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 2, name: "Dropped (1)" })).toBeVisible();
    await expect(canvas.getByText("Dropped Feb 19, 2027 by Carlos Benitez")).toBeVisible();
    await expect(await changesOf(canvasElement, "Maya Okafor")).toEqual(["Drop", "Remove"]);
    await pickChange(canvasElement, "Maya Okafor", "Drop");
    const ask = await dialog();
    await expect(ask.getByText("Their router keys are paused.")).toBeVisible();
    await expect(ask.getByRole("button", { name: "Drop" })).toBeDisabled();
    await userEvent.type(ask.getByRole("textbox", { name: "Why?" }), "Took a full-time job");
    await userEvent.click(ask.getByRole("button", { name: "Drop" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/drop", { cohortId: "c12", userId: "maya", drop: true, note: "Took a full-time job" }]]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Undo drop Nia Brooks" }));
    await userEvent.click((await dialog()).getByRole("button", { name: "Undo drop" }));
    await waitFor(() => expect(sent()[1]).toEqual(["/api/admin/cohorts/drop", { cohortId: "c12", userId: "nia", drop: false, note: "" }]));
  },
};

/** Nothing can be finished before the last day. */
export const TooEarly: Story = {
  render: () => <FinishView cohort={cohort} closing={NO_KEYS} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("You can do this from the last day on.")).toBeVisible();
  },
};

export const Finish: Story = {
  render: () => <FinishView cohort={over} closing={closing} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Make its fellows alumni" }));
    const ask = await dialog();
    await expect(ask.getByText("Sam Ortiz: Only an Admin can change their account")).toBeVisible();
    await expect(ask.getByText("Ida Berg: They're a fellow in another cohort now")).toBeVisible();
    await expect(ask.queryByRole("checkbox", { name: "Omar Haddad" })).toBeNull();
    await userEvent.click(ask.getByRole("checkbox", { name: "Ben Cole" }));
    const words = ask.getByRole("textbox", { name: "To go on, type close cohort c11" });
    const finish = ask.getByRole("button", { name: "Make 3 fellows alumni" });
    await expect(finish).toBeDisabled();
    await userEvent.type(words, "close cohort c12");
    await expect(finish).toBeDisabled();
    await userEvent.clear(words);
    await userEvent.type(words, " Close cohort C11 ");
    await userEvent.click(finish);
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/finish", { cohortId: "c12", userIds: ["ana", "maya", "lee"], keys: ["1", "3", "5"], words: " Close cohort C11 " }]]));
  },
};

/** Which keys stop and which stay on is said first, and follows who's ticked. */
export const FinishAndKeys: Story = {
  render: () => <FinishView cohort={over} closing={closing} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Make its fellows alumni" }));
    const ask = await dialog();
    const lines = (name: string) => within(ask.getByRole("list", { name })).getAllByRole("listitem").map(({ textContent }) => textContent);
    await expect(lines("These router keys are paused (4)")).toEqual(["Ana Lima Coding key code-1", "Ben Cole Models key models-2", "Maya Okafor Models key models-3", "Omar Haddad Models key models-5"]);
    await expect(lines("These keep working (1)")).toEqual(["The team Night Owls Models key models-4"]);
    await userEvent.click(ask.getByRole("checkbox", { name: "Ben Cole" }));
    await expect(lines("These router keys are paused (3)")).not.toContain("Ben Cole Models key models-2");
  },
};

/** A cohort that was finished before, with alumni whose keys still work. */
export const KeysOfAlumni: Story = {
  render: () => <FinishView cohort={{ ...over, members: over.members.filter(({ alum }) => alum) }} closing={{ ...closing, keys: closing.keys.filter(({ fellow }) => !fellow) }} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Pause the keys of its alumni" }));
    const ask = await dialog();
    await expect(ask.getByRole("button", { name: "Pause one router key" })).toBeDisabled();
    await userEvent.type(ask.getByRole("textbox", { name: "To go on, type close cohort c11" }), "close cohort c11");
    await userEvent.click(ask.getByRole("button", { name: "Pause one router key" }));
    await waitFor(() => expect(sent()).toEqual([["/api/admin/cohorts/finish", { cohortId: "c12", userIds: [], keys: ["5"], words: "close cohort c11" }]]));
  },
};

/** Without an answer from the router nothing can be paused, so nobody becomes an alum either. */
export const RouterDidNotAnswer: Story = {
  render: () => <FinishView cohort={over} closing={{ ...closing, router: "unavailable" }} actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Make its fellows alumni" }));
    const ask = await dialog();
    await expect(ask.getByRole("status")).toHaveTextContent("The classroom router didn't answer");
    await expect(ask.getByRole("button", { name: "Make 4 fellows alumni" })).toBeDisabled();
  },
};

/** Before an Admin opens a cohort again, the form says which keys come back, and that alumni's don't. */
export const OpenAgain: Story = {
  render: () => <CohortView cohort={over} term="SPRING" paused={{ paused: 9, resuming: 2 }} actor={staff("ADMIN")} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Edit" }));
    await expect((await dialog()).getByText(/Finishing this cohort paused 9 router keys.*2 router keys of fellows work again.*their keys stay paused/)).toBeVisible();
  },
};

/** Someone who's also a fellow somewhere else keeps their keys, and the question says so. */
export const DropWithKeysThatStay: Story = {
  render: () => <CohortView cohort={{ ...cohort, members: [member("ida", "Ida Berg", { keys: 1, keepsKeys: true })] }} term="SPRING" actor={staff("COHORT_MANAGER")} />,
  play: async ({ canvasElement }) => {
    await pickChange(canvasElement, "Ida Berg", "Drop");
    const ask = await dialog();
    await expect(ask.getByText(/Their router key keeps working, because/)).toBeVisible();
    await expect(ask.queryByText(/paused/)).toBeNull();
  },
};
