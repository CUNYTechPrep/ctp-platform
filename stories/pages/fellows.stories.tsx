import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { FellowsView } from "../../app/fellows/fellows-view";
import { Toaster } from "../../components/ui/sonner";
import { NO_FILTERS } from "../../lib/badges/filters";

const post = createFetchStub(() => jsonResponse({ ok: true }));
const refused = createFetchStub(() => jsonResponse({ error: "conflict", message: "Their badges changed since you opened this page." }, 409));

const cohorts = ["C12"];
const entries = { of: 6, turnedIn: 5, missing: 1, excused: 1, section: "Friday 3:00 PM", last: 7 };
const sections = [{ publicId: null, id: "friday", name: "Friday 3:00 PM" }, { publicId: null, id: "tuesday", name: "Tuesday 6:30 PM" }];
const toward = { level: 2 as const, next: 3 as const, parts: [{ id: "agents" as const, week: 6 }, { id: "execution" as const, week: 4 }, { id: "ownership" as const, week: null }, { id: "collaboration" as const, week: 5 }], without: [], noLevel: [] };
const rows: ComponentProps<typeof FellowsView>["list"]["rows"] = [
  { publicId: null, id: "maya", name: "Maya Okafor", githubLogin: "example-maya-okafor", roles: ["FELLOW" as const], badges: { level: 2 as const, roles: ["DEVOPS" as const] }, cohorts, tracks: ["WEB_DEV" as const], mine: true, entries, toward, checkIns: [], toGive: [] },
  { publicId: null, id: "omar", name: "Omar Reyes", githubLogin: "example-omar-reyes", roles: ["FELLOW" as const], badges: { level: 1 as const, roles: [] }, cohorts, tracks: [], mine: true, entries: { of: 0, turnedIn: 0, missing: 0, excused: 0, section: "Tuesday 6:30 PM", last: null }, toward: null, checkIns: [], toGive: [] },
  { publicId: null, id: "priya", name: "Priya Nair", githubLogin: null, roles: ["ALUMNI" as const], badges: { level: 3 as const, roles: [] }, cohorts: [], tracks: [], mine: true, entries: null, toward: null, checkIns: [], toGive: [] },
];

const meta = {
  title: "Pages/Fellows",
  component: FellowsView,
  args: { list: { total: rows.length, page: 1, sections, sprints: true, rows }, filters: NO_FILTERS, pageCount: 1 },
  parameters: { pathname: "/fellows" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: post.install,
} satisfies Meta<typeof FellowsView>;

export default meta;
type Story = StoryObj<typeof meta>;

const open = async (canvasElement: HTMLElement, name: string) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: `Change the badges of ${name}` }));
  const dialog = await within(document.body).findByRole("dialog");
  // It fades in.
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
};
const sent = () => (post.spy.mock.calls as unknown as [string, RequestInit][]).map(([, init]) => JSON.parse(String(init.body)) as unknown);

export const Everyone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("5 of 6 turned in, 1 excused")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/fellows/maya");
    await expect(canvas.getByRole("link", { name: "Missing an entry" })).toHaveAttribute("href", "/fellows?missing=1");
    await expect(canvas.queryByRole("link", { name: "Worth a check-in" })).toBeNull();
  },
};

/** The page opened on who's ready by itself. A search from there is for everyone, and not when they picked it. */
export const SearchesEveryone: Story = {
  args: { filters: { ...NO_FILTERS, ready: true }, byItself: true, pageCount: 2 },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('input[name="ready"]')).toBeNull();
    await expect(within(canvasElement).getByRole("link", { name: "Ready to review" })).toHaveAttribute("aria-current");
    // The next page is the same.
    await expect(within(canvasElement).getByRole("link", { name: "Next" })).toHaveAttribute("href", "/fellows?page=2");
  },
};
export const SearchesWhoIsReady: Story = {
  args: { filters: { ...NO_FILTERS, ready: true } },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('input[name="ready"]')).toHaveValue("1");
  },
};

/** Each fellow is a block, and still a row of the table for a screen reader. */
export const OnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByRole("row", { name: /^Maya Okafor/ });
    await expect(getComputedStyle(row).display).toBe("block");
    await expect(within(row).getByRole("rowheader", { name: "Maya Okafor" })).toBeVisible();
    row.scrollIntoView({ block: "center" });
    const box = row.getBoundingClientRect();
    await expect(document.elementFromPoint(box.left + 6, box.top + 6)).toBe(within(row).getByRole("link", { name: "Maya Okafor" }));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

/** The filters go along to a fellow's page and into a search. */
export const OneClassMissingAnEntry: Story = {
  args: { list: { total: 1, page: 1, sections, sprints: true, rows: [rows[0]!] }, filters: { ...NO_FILTERS, section: "friday", missing: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/fellows/maya?section=friday&missing=1");
    await expect(canvas.getByRole("link", { name: "Friday 3:00 PM" })).toHaveAttribute("aria-current", "page");
    await expect(new FormData(canvasElement.querySelector("form")!).get("section")).toBe("friday");
  },
};

export const NobodyMissesOne: Story = { args: { list: { total: 0, page: 1, sections, sprints: true, rows: [] }, filters: { ...NO_FILTERS, missing: true } } };

/** Who can be looked at for the next level. The page says what it can't check. */
export const ReadyToReview: Story = {
  args: { list: { total: 1, page: 1, sections, sprints: true, rows: [{ ...rows[0]!, entries: { ...entries, missing: 0, of: 5 } }] }, filters: { ...NO_FILTERS, section: "friday", ready: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Ready to review" })).toHaveAttribute("aria-current");
    await expect(canvas.getByText(/^In the last sprint, they were in every class or excused/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/fellows/maya?section=friday&ready=1");
    await expect(canvas.getByRole("link", { name: "Missing an entry" })).toHaveAttribute("href", "/fellows?section=friday&missing=1");
    await expect(canvasElement.querySelector('input[name="ready"]')).toHaveValue("1");
  },
};

/** With accepted evidence in all four parts too. */
export const ReadyWithTheEvidence: Story = {
  args: { list: { total: 1, page: 1, sections, sprints: true, rows: [{ ...rows[0]!, toward: { ...toward, parts: toward.parts.map((part) => ({ ...part, week: 6 })) } }] }, filters: { ...NO_FILTERS, ready: true, shown: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Ready, with the evidence" })).toHaveAttribute("aria-current");
    await expect(canvas.getByText("4 of 4 parts accepted for FE3")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Maya Okafor" })).toHaveAttribute("href", "/fellows/maya?ready=2");
  },
};

/** Only an instructor has this one, for the fellows they teach. */
export const WorthACheckIn: Story = {
  args: { teaches: true, list: { total: 1, page: 1, sections, sprints: true, rows: [{ ...rows[1]!, checkIns: ["They wrote twice in a row that no one helped them."] }] }, filters: { ...NO_FILTERS, check: true } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("They wrote twice in a row that no one helped them.")).toBeVisible();
    await expect(canvas.getByText(/Fellows don't see this/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Omar Reyes" })).toHaveAttribute("href", "/fellows/omar?check=1");
  },
};

export const NobodyToReview: Story = { args: { list: { total: 0, page: 1, sections, sprints: true, rows: [] }, filters: { ...NO_FILTERS, ready: true } } };

/** A track without sprints has no list for it. */
export const WithoutSprints: Story = {
  args: { list: { total: rows.length, page: 1, sections, sprints: false, rows } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("link", { name: "Ready to review" })).toBeNull();
  },
};

export const NobodyFound: Story = { args: { list: { total: 0, page: 1, sections, sprints: true, rows: [] }, filters: { ...NO_FILTERS, q: "zed" } } };

/** Picking a badge asks first, and names the fellow and the badge. */
export const GivesALevel: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Omar Reyes");
    // Nobody skips a level.
    await expect(dialog.getAllByRole("button", { name: /^FE/ }).map(({ textContent }) => textContent)).toEqual(["FE2"]);
    await userEvent.click(dialog.getByRole("button", { name: "FE2" }));
    await expect(dialog.getByRole("heading", { name: "Give Omar Reyes the FE2 badge?" })).toBeVisible();
    await expect(post.spy).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Go back" }));
    await expect(dialog.getByRole("heading", { name: "Badges of Omar Reyes" })).toBeVisible();
    await expect(post.spy).not.toHaveBeenCalled();

    await userEvent.click(dialog.getByRole("button", { name: "FE2" }));
    await expect(dialog.getByRole("button", { name: "Give FE2" })).toBeDisabled();
    await userEvent.type(dialog.getByRole("textbox", { name: "Why?" }), "Led two reviews");
    await userEvent.click(dialog.getByRole("button", { name: "Give FE2" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "omar", change: { kind: "LEVEL", from: 1, to: 2 }, note: "Led two reviews" }]));
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(routerMock.refresh).toHaveBeenCalled();
  },
};

export const TakesARoleBadgeAway: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Maya Okafor");
    await userEvent.click(dialog.getByRole("button", { name: "Take away DevOps" }));
    await expect(dialog.getByRole("heading", { name: "Take the DevOps badge away from Maya Okafor?" })).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Take DevOps away" }));
    await waitFor(() => expect(sent()).toEqual([{ userId: "maya", change: { kind: "DEVOPS", give: false }, note: "" }]));
  },
};

/** Someone who isn't a fellow anymore keeps their badges, and gets no new ones. */
export const FormerFellow: Story = {
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Priya Nair");
    await expect(dialog.getByRole("button", { name: "FE4" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Give TPM" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "FE2" })).toBeEnabled();
  },
};

export const ChangedMeanwhile: Story = {
  beforeEach: refused.install,
  play: async ({ canvasElement }) => {
    const dialog = await open(canvasElement, "Omar Reyes");
    await userEvent.click(dialog.getByRole("button", { name: "Give Security" }));
    await userEvent.click(dialog.getByRole("button", { name: "Give Security" }));
    await waitFor(() => expect(within(document.body).getByText("Nothing was changed")).toBeVisible());
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
  },
};

/** Web dev staff see a data science fellow's badges and can't change them. */
export const AnotherTrack: Story = {
  args: { list: { total: 2, page: 1, sections, sprints: true, rows: [rows[0]!, { ...rows[1]!, tracks: ["DATA_SCIENCE"], mine: false, entries: null }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Change the badges of Maya Okafor" })).toBeVisible();
    await expect(canvas.getByText(/Data science/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Change the badges of Omar Reyes" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Omar Reyes" })).toBeNull();
  },
};

/** An instructor has the same page about the fellows they teach, outside Admin. */
export const ForAnInstructor: Story = {
  args: { teaches: true, list: { total: 1, page: 1, sections: [sections[0]!], sprints: true, rows: [rows[0]!] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("link", { name: "Admin" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Change the badges of Maya Okafor" })).toBeVisible();
  },
};

/** Who met what a role asks for, and doesn't have its badge yet. */
export const RoleBadgesToGive: Story = {
  args: { list: { total: 1, page: 1, sections, sprints: true, rows: [{ ...rows[1]!, toGive: [{ userId: "omar", teamId: "owls", team: "Night Owls", semesterId: "spring", track: "WEB_DEV", sprint: 2, weeks: [5, 6], role: "TPM", is: "met", why: null, going: null, checks: [], given: false, declined: false, has: false }] }] }, filters: { ...NO_FILTERS, role: "ANY" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Met TPM in Sprint 2, Night Owls")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Role badge to give" })).toHaveAttribute("aria-current");
    await expect(canvas.getByRole("link", { name: "DevOps" })).toHaveAttribute("href", "/fellows?role=devops");
    await expect(canvas.getByRole("link", { name: "Omar Reyes" })).toHaveAttribute("href", "/fellows/omar?role=any");
  },
};
