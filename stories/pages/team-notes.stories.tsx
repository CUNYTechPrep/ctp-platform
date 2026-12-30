import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { NotesView } from "@/app/teaching/team-notes/notes-view";
import { OneTeamView } from "@/app/teaching/team-notes/one-team-view";
import { Toaster } from "@/components/ui/sonner";
import { tellSignedOut } from "@/lib/auth/signed-out";
import { draftKey } from "@/lib/team-notes/drafts";
import type { TeamNote } from "@/lib/team-notes/notes";
import type { NotesPage, TeamToNote } from "@/lib/team-notes/service";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const place = { semesterId: "spring", track: "WEB_DEV" as const, cohortId: "c12", semester: "C12, Spring" };
const friday = { ...place, id: "friday", slug: "friday", name: "Friday 3:00 PM" };
const note = (id: string, more: Partial<TeamNote>): TeamNote => ({ id, week: 5, worry: 2, text: "The map works.", followUp: "", followedUp: false, by: "Priya Nair", mine: false, at: "2027-03-19T20:10:00.000Z", changed: false, ...more });
const team = (id: string, name: string, more: Partial<TeamToNote> = {}): TeamToNote => ({ id, name, project: "", plansHere: false, people: ["Ana Reyes", "Sam Lee"], notes: [], before: [], followUps: [], facts: { plan: null, roles: [], standupWeek: null, standups: [], away: null }, ...more });

const waits = note("w4", { week: 4, worry: 3, text: "They wait for a list of buildings.", followUp: "Do they have the list?" });
const owls = team("owls", "Night Owls", {
  project: "A map of quiet places to study at night",
  plansHere: true,
  before: [waits, note("w4b", { week: 4, worry: 4, by: "Daniel Park", text: "Nobody asked for the list yet." }), note("w3", { week: 3, worry: 1 })],
  followUps: [waits],
  facts: {
    plan: { done: 2, all: 3, finished: false },
    roles: [{ role: "TPM", name: "Ana Reyes" }],
    standupWeek: 5,
    standups: [{ name: "Ana Reyes", did: "Drew the tables.", next: "Search.", inTheWay: "" }, { name: "Sam Lee", did: "The map.", next: "", inTheWay: "The list of buildings" }],
    away: [{ name: "Sam Lee", excused: true }],
  },
});
const makers = team("makers", "Badge Makers", { notes: [note("n1", { worry: 5, text: "Two people do all of the work." })] });
const page: NotesPage = { sections: [friday, { ...friday, id: "tuesday", slug: "tuesday", name: "Tuesday 6:30 PM" }], section: friday, weeks: [5, 4, 3], week: 5, teams: [makers, owls, team("trains", "Slow Trains")] };

async function pick(form: ReturnType<typeof within>, worry: string) {
  await userEvent.click(form.getByRole("combobox", { name: "How worried are you?" }));
  await userEvent.click(await within(document.body).findByRole("option", { name: worry }));
  await waitFor(() => expect(within(document.body).queryByRole("listbox")).toBeNull());
}

const meta = {
  title: "Pages/Team notes",
  component: NotesView,
  args: { userId: "priya", by: "name", page },
  parameters: { pathname: "/teaching/team-notes" },
  decorators: [(Story) => (<><Story /><Toaster /></>)],
  beforeEach: () => {
    localStorage.clear();
    const undo = put.install();
    return () => {
      undo();
      localStorage.clear();
    };
  },
} satisfies Meta<typeof NotesView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The line at the top names the teams without a note. Pick a number, write why, and save. */
export const AfterClass: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("No note for Week 5 yet: Night Owls and Slow Trains.")).toBeVisible();
    await expect(canvas.getByText("Week 4: 3 and 4")).toBeVisible();
    const form = within(canvas.getByRole("form", { name: "Your note about Night Owls" }));
    // Nothing is picked beforehand.
    await expect(form.getByRole("combobox", { name: "How worried are you?" })).toHaveTextContent("Pick one");
    await userEvent.type(form.getByLabelText("Why"), "Search is late");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await expect(form.getByRole("alert")).toHaveTextContent("Say how worried you are first.");
    await pick(form, "4, Needs help this week");
    await expect(form.getByText("Not saved yet. This browser keeps it for you.")).toBeVisible();
    await expect(localStorage.getItem(draftKey("priya", "owls", 5))).toContain("Search is late");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(within(document.body).getByText("Saved your note about Night Owls")).toBeVisible());
    await expect(JSON.parse(String(put.spy.mock.calls[0]![1]!.body))).toEqual({ teamId: "owls", week: 5, worry: 4, text: "Search is late", followUp: "", seen: null });
    await expect(localStorage.getItem(draftKey("priya", "owls", 5))).toBeNull();
  },
};

/** What someone typed before the page closed is there again. */
export const TypedBefore: Story = {
  beforeEach: () => localStorage.setItem(draftKey("priya", "trains", 5), JSON.stringify({ worry: 3, text: "Half a sentence", followUp: "", seen: null, at: Date.now() })),
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await expect(form.getByLabelText("Why")).toHaveValue("Half a sentence");
    await expect(form.getByRole("combobox", { name: "How worried are you?" })).toHaveTextContent("3, Slipping, check in with them");
  },
};

/** They signed out in another tab. What they typed here goes, also when this browser didn't keep it. */
export const SignedOutElsewhere: Story = {
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await userEvent.type(form.getByLabelText("Why"), "Half a sentence");
    localStorage.clear();
    tellSignedOut();
    await waitFor(() => expect(within(canvasElement).queryByDisplayValue("Half a sentence")).toBeNull());
    await expect(localStorage.length).toBe(0);
  },
};

/** A save that doesn't work keeps the words. */
export const NotSaved: Story = {
  play: async ({ canvasElement }) => {
    put.spy.mockImplementation(async () => jsonResponse({ message: "That class hasn't started yet." }, 409));
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Slow Trains" }));
    await pick(form, "1, On track");
    await userEvent.type(form.getByLabelText("Why"), "Good");
    await userEvent.click(form.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(form.getByRole("alert")).toHaveTextContent("That class hasn't started yet."));
    await expect(form.getByLabelText("Why")).toHaveValue("Good");
  },
};

/** With the highest number on top. Someone who has a note reads it, and can change it. */
export const MostWorriedFirst: Story = {
  args: { by: "worried", page: { ...page, teams: [team("a", "Apples", { notes: [note("m", { mine: true, worry: 2, text: "Mine", changed: true })] }), makers] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)).toEqual(["Badge Makers", "Apples"]);
    await expect(canvas.getByText("Every team has a note for Week 5.")).toBeVisible();
    await expect(canvas.getByText("You, changed on March 19")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Change/ }));
    await expect(canvas.getByLabelText("Why")).toHaveValue("Mine");
    await userEvent.click(canvas.getByRole("button", { name: "Close" }));
    await userEvent.click(canvas.getByRole("button", { name: /Add your note/ }));
    await expect(canvas.getByRole("form", { name: "Your note about Badge Makers" })).toBeVisible();
  },
};

/** What someone wanted to look at again goes away once it's done, and can come back. */
export const FollowUp: Story = {
  play: async ({ canvasElement }) => {
    const part = within(within(canvasElement).getByRole("region", { name: "To follow up with Night Owls" }));
    await userEvent.click(part.getByRole("button", { name: /Done/ }));
    await waitFor(() => expect(within(document.body).getByRole("button", { name: "Undo" })).toBeVisible());
    await expect(JSON.parse(String(put.spy.mock.calls[0]![1]!.body))).toEqual({ id: "w4", done: true, seen: expect.any(String) });
  },
};

/** Offline or signed out the page stays as it is. Loading it again would take what's typed along. */
export const FollowUpWhileSignedOut: Story = {
  play: async ({ canvasElement }) => {
    routerMock.refresh.mockClear();
    put.spy.mockImplementation(async () => jsonResponse({ message: "Sign in first." }, 401));
    const part = within(within(canvasElement).getByRole("region", { name: "To follow up with Night Owls" }));
    await userEvent.click(part.getByRole("button", { name: /Done/ }));
    await waitFor(() => expect(within(document.body).getByText("Sign in first.")).toBeVisible());
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

/** It was changed in another tab, so nothing is written over it without asking. */
export const ChangedSomewhereElse: Story = {
  args: { page: { ...page, teams: [team("a", "Apples", { notes: [note("m", { mine: true, text: "From my phone" })] })] } },
  beforeEach: () => localStorage.setItem(draftKey("priya", "a", 5), JSON.stringify({ worry: 3, text: "From my laptop", followUp: "", seen: null, at: Date.now() })),
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByRole("form", { name: "Your note about Apples" }));
    await expect(form.getByText("From my phone")).toBeVisible();
    await expect(form.getByRole("button", { name: /^Save/ })).toBeDisabled();
    await userEvent.click(form.getByRole("button", { name: "Keep what I typed" }));
    await expect(form.getByRole("button", { name: /^Save/ })).toBeEnabled();
    await expect(form.getByLabelText("Why")).toHaveValue("From my laptop");
  },
};

export const NoClassYet: Story = { args: { page: { ...page, weeks: [], week: null, teams: [] } } };
export const NoTeamsYet: Story = { args: { page: { ...page, teams: [] } } };

/** Every week of one team. */
export const OneTeam: Story = {
  render: () => <OneTeamView team={{ id: "owls", name: "Night Owls", sectionId: "friday", notes: [...owls.before] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(canvas.getByRole("list", { name: "Weeks before, Night Owls" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Week 3: 1", "Week 4: 3 and 4"]);
    await expect(canvas.getByText("Nobody asked for the list yet.")).toBeVisible();
  },
};
export const OneTeamWithoutNotes: Story = { render: () => <OneTeamView team={{ id: "owls", name: "Night Owls", sectionId: null, notes: [] }} /> };
