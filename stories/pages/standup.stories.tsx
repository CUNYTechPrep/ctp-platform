import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { OwnPlanView } from "../own-plan-view";
import { Toaster } from "../../components/ui/sonner";
import type { DashboardPages } from "../../lib/dashboard/pages";
import type { TeamStandup } from "../../lib/standup/service";
import type { OwnSprint } from "../../lib/team-plan/sprints";

const put = createFetchStub(() => jsonResponse({ ok: true }));
const sent = (at = 0) => JSON.parse(String((put.spy.mock.calls as unknown as [string, RequestInit][])[at]![1].body));
const pages: DashboardPages = [{ url: "/me", title: "Dashboard" }, { url: "/me/sprint", title: "Sprint" }, { url: "/me/team", title: "Your team" }, { url: "/me/teams", title: "Sprint recap" }];
const AT = "2027-03-05T20:10:00.000Z";
const note = { did: "Drew the tables.", next: "Search.", inTheWay: "Waits for a list of buildings.", at: AT, by: "Ana Lima" };

const owls: TeamStandup = {
  id: "owls",
  name: "Night Owls",
  cohort: "C12, Spring",
  weeks: [6, 5, 4, 3],
  week: 6,
  locked: false,
  sprint: 2,
  opens: null,
  tpm: { name: "Ana Lima", you: false },
  people: [
    { member: "ana", name: "Ana Lima", you: false, note: null, own: { did: "The map.", next: "Real spots.", inTheWay: "", at: AT, by: null } },
    { member: "ben", name: "Ben Cole", you: false, note: null, own: null },
    { member: "maya", name: "Maya Okafor", you: true, note, own: null },
  ],
};

/** A partner's team has nothing from GitHub, and still has its standup. */
const withNotes = (standup: TeamStandup): OwnSprint => ({
  id: standup.id, name: standup.name, project: "", northStar: { text: "", at: null }, cohort: standup.cohort, sprints: [1, 2], later: [], coming: null, sprint: 2, weeks: [5, 6], stage: "progress", starts: new Date("2027-03-05T20:00:00.000Z"), ends: new Date("2027-03-12T20:00:00.000Z"), over: false, canStart: true, needs: null, late: false,
  tpm: standup.tpm, roles: [], out: [], people: [], plan: { text: { goal: "Search works.", away: "", waitsOn: "" }, at: AT, by: "Gus Hale" }, retro: null, hasRetro: true, tryNow: null, work: null, taken: [], waits: { clashes: [], waits: [] }, nudge: null, partner: true, ask: null, closed: null, open: { plan: true, retro: false }, before: [], opens: { now: 2, plan: 2 }, standup,
  notes: standup.weeks.filter((week) => week > 4).map((week) => ({ week, people: standup.people.map(({ name, note, own }) => ({ name, standup: { note, own } })) })),
});

const meta = {
  title: "Pages/Standup",
  component: OwnPlanView,
  args: { frame: { pages, current: "/me/sprint" }, on: "standup", teams: [withNotes(owls)] },
  parameters: { pathname: "/me/sprint/standup" },
  decorators: [
    (Story) => (
      <>
        <Story />
        <Toaster />
      </>
    ),
  ],
  beforeEach: () => {
    // A toast stays for the next story, and its Undo too.
    toast.dismiss();
    return put.install();
  },
} satisfies Meta<typeof OwnPlanView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Someone else is the TPM. They read everything, and can write their own version. */
export const OnTheTeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Ana Lima is the TPM in Sprint 2 and writes these/)).toBeVisible();
    await expect(canvas.getByText("Not filled in")).toBeVisible();
    await expect(canvas.queryByRole("group", { name: /^Standup note about/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Write your own version" }));
    const own = within(canvas.getByRole("group", { name: "Standup note about you" }));
    await expect(canvas.getByRole("button", { name: "Save your note" })).toBeDisabled();
    await userEvent.type(own.getByRole("textbox", { name: "Did about you" }), "Drew the tables, and wrote down why.");
    await userEvent.click(canvas.getByRole("button", { name: "Save your note" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toEqual({ teamId: "owls", week: 6, member: "maya", did: "Drew the tables, and wrote down why.", next: "", inTheWay: "", seen: null, standIn: false });
    await waitFor(() => expect(routerMock.refresh).toHaveBeenCalled());
    // What Ana wrote is still there.
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
  },
};

/** The TPM isn't in class, so someone who's there writes. */
export const StandsIn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "The TPM isn't here, I'll write them" }));
    await expect(canvas.getByText(/You're writing for Ana Lima/)).toBeVisible();
    const ben = within(canvas.getByRole("group", { name: "Standup note about Ben Cole" }));
    await userEvent.type(ben.getByRole("textbox", { name: "Next about Ben Cole" }), "Subway directions");
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ member: "ben", next: "Subway directions", standIn: true });
  },
};

/** The TPM has boxes for everyone. */
export const Tpm: Story = {
  args: { teams: [withNotes({ ...owls, tpm: { name: "Maya Okafor", you: true }, people: owls.people.map((person) => (person.you ? { ...person, note: null } : person)) })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("group", { name: /^Standup note about/ })).toHaveLength(3);
    // What Ana wrote about themselves stays above the boxes.
    await expect(canvas.getByText("Ana Lima wrote this on March 5")).toBeVisible();
  },
};

const asTpm: TeamStandup = { ...owls, tpm: { name: "Maya Okafor", you: true }, people: owls.people.map((person) => (person.you ? { ...person, note: null } : person)) };
/** One button for everyone's notes. What doesn't save stays in its boxes and says why. */
export const SavingAllOfThem: Story = {
  args: { teams: [withNotes(asTpm)] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Did about Ana Lima" }), "The map");
    await userEvent.type(canvas.getByRole("textbox", { name: "Next about Ben Cole" }), "Search");
    await expect(canvas.getByRole("status")).toHaveTextContent("2 notes aren't saved yet.");
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    await userEvent.click(canvas.getByRole("link", { name: "Sprint 1" }));
    await expect(ask).toHaveBeenCalledOnce();
    ask.mockRestore();
    put.spy.mockImplementationOnce(async () => jsonResponse({ ok: true })).mockImplementationOnce(async () => jsonResponse({ message: "They aren't on the team anymore. The page shows who is now." }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Not saved. They aren't on the team anymore.");
    await expect([sent(0).member, sent(1).member]).toEqual(["ana", "ben"]);
    await expect(canvas.getByRole("textbox", { name: "Next about Ben Cole" })).toHaveValue("Search");
    await expect(canvas.getByRole("textbox", { name: "Did about Ana Lima" })).toHaveValue("The map");
    await expect(canvas.getByRole("status")).toHaveTextContent("1 note isn't saved yet.");
  },
};

/** Offline or signed out, loading the page again would take the words away. So it stays as it is. */
export const NothingSavedSignedOut: Story = {
  args: { teams: [withNotes(asTpm)] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    routerMock.refresh.mockClear();
    await userEvent.type(canvas.getByRole("textbox", { name: "Did about Ana Lima" }), "The map");
    for (const [answer, says] of [[async () => jsonResponse({ message: "Sign in first." }, 401), "Not saved. Sign in first."], [async () => Promise.reject(new TypeError("offline")), "We couldn't tell if that was saved."]] as const) {
      put.spy.mockImplementation(answer);
      await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
      await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent(says));
      await waitFor(() => expect(canvas.getByRole("button", { name: "Save all notes" })).toBeEnabled());
      await expect(canvas.getByRole("textbox", { name: "Did about Ana Lima" })).toHaveValue("The map");
    }
    await expect(routerMock.refresh).not.toHaveBeenCalled();
  },
};

/** Emptying the boxes takes a note away, and Undo puts its words back. */
export const TakesOneAway: Story = {
  args: { teams: [withNotes({ ...asTpm, people: asTpm.people.map((person) => (person.member === "ben" ? { ...person, note: { ...note, next: "", inTheWay: "" } } : person)) })] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByRole("textbox", { name: "Did about Ben Cole" }));
    await expect(canvas.getByText("Saving empty boxes takes the note away. You can undo that right after.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ member: "ben", did: "", seen: AT });
    await userEvent.click(await within(document.body).findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledTimes(2));
    await expect(sent(1)).toMatchObject({ member: "ben", did: "Drew the tables.", seen: null });
    await expect(await canvas.findByText("The note is back.")).toBeVisible();
  },
};

/** Someone typed something new before they pressed Undo. Their words stay. */
export const UndoAfterTyping: Story = {
  args: TakesOneAway.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.clear(box);
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    const undo = await within(document.body).findByRole("button", { name: "Undo" });
    await userEvent.type(box, "Search");
    await userEvent.click(undo);
    await waitFor(() => expect(put.spy).toHaveBeenCalledTimes(2));
    await expect(await canvas.findByText("1 note isn't saved yet.")).toBeVisible();
    await expect(box).toHaveValue("Search");
  },
};

/** Undo doesn't work, before the page knows that the note is gone. Its words are in the boxes then, with what went wrong. */
export const UndoDoesNotWork: Story = {
  args: TakesOneAway.args,
  render: function Render(args) {
    const [newer, setNewer] = useState(false);
    const people = asTpm.people.map((person) => (person.member === "ben" ? { ...person, note: null } : person));
    return (
      <>
        <button type="button" onClick={() => setNewer(true)}>
          The page gets newer
        </button>
        <OwnPlanView {...args} teams={newer ? [withNotes({ ...asTpm, people })] : args.teams} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.clear(canvas.getByRole("textbox", { name: "Did about Ben Cole" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    const undo = await within(document.body).findByRole("button", { name: "Undo" });
    put.spy.mockImplementationOnce(async () => jsonResponse({ message: "Try again in a moment." }, 409));
    await userEvent.click(undo);
    await waitFor(() => expect(put.spy).toHaveBeenCalledTimes(2));
    await userEvent.click(canvas.getByRole("button", { name: "The page gets newer" }));
    await expect(await canvas.findByText("Not saved. Try again in a moment.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Did about Ben Cole" })).toHaveValue("Drew the tables.");
    await expect(canvas.getByText("1 note isn't saved yet.")).toBeVisible();
  },
};

/** The next week opens while someone types. The page stays on theirs, and says so. */
export const TheNextWeekOpens: Story = {
  args: { teams: [withNotes({ ...asTpm, opens: { week: 7, at: "2027-03-12T19:00:00.000Z", wait: 1500 } })] },
  beforeEach: () => {
    const [before, install] = [window.location.href, put.install()];
    return () => {
      window.history.replaceState(null, "", before);
      if (typeof install === "function") (install as () => void)();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Week 7 opens Friday, March 12/)).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "Next about Ben Cole" }), "Search");
    await expect(await canvas.findByRole("link", { name: "open Week 7" }, { timeout: 5000 })).toHaveAttribute("href", "/me/sprint/standup?week=7");
    await expect(window.location.search).toBe("?week=6");
    await expect(canvas.getByRole("textbox", { name: "Next about Ben Cole" })).toHaveValue("Search");
  },
};

/** The address keeps the sprint that's on the page. So when a teammate finishes it, a note that didn't save stays in its boxes. */
export const KeepsTheSprint: Story = {
  tags: ["!design-system"],
  args: { teams: [withNotes(asTpm)] },
  beforeEach: () => {
    const before = window.location.href;
    window.history.replaceState(null, "", "/me/sprint/standup");
    return () => window.history.replaceState(null, "", before);
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(window.location.search).toBe("?sprint=2"));
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Next about Ben Cole" }), "Search");
    put.spy.mockImplementationOnce(async () => jsonResponse({ message: "The sprint is finished, so its notes stay as they are." }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Not saved. The sprint is finished");
    // The page loads again with this address, so it opens the same sprint.
    await expect(window.location.search).toBe("?sprint=2");
    await expect(canvas.getByRole("textbox", { name: "Next about Ben Cole" })).toHaveValue("Search");
  },
};

/** A teammate saved the same note in between. Both are there until someone picks. */
export const ChangedWhileTyping: Story = {
  render: function Changed(args) {
    const [newer, setNewer] = useState(false);
    const people = asTpm.people.map((person) => (newer && person.member === "ben" ? { ...person, note: { ...note, did: "The filters.", at: "2027-03-05T20:20:00.000Z" } } : person));
    return (
      <>
        <button type="button" onClick={() => setNewer(true)}>
          Ana saves
        </button>
        <OwnPlanView {...args} teams={[withNotes({ ...asTpm, people })]} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole("textbox", { name: "Did about Ben Cole" });
    await userEvent.type(box, "Search works");
    await userEvent.click(canvas.getByRole("button", { name: "Ana saves" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Ana Lima changed this note while you were typing.");
    await expect(canvas.getByText("The filters.")).toBeVisible();
    await expect(box).toHaveValue("Search works");
    await expect(canvas.getByRole("button", { name: "Save all notes" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Keep what I typed about Ben Cole" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save all notes" }));
    await waitFor(() => expect(put.spy).toHaveBeenCalledOnce());
    await expect(sent()).toMatchObject({ member: "ben", did: "Search works", seen: "2027-03-05T20:20:00.000Z" });
  },
};

const opens = { week: 7, at: "2027-03-12T19:00:00.000Z", wait: 86_400_000 };

/** Before the next class, it says when that week opens, and which week this is. */
export const BeforeClass: Story = {
  args: { teams: [withNotes({ ...owls, opens })] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText("Week 7 opens Friday, March 12 at 2:00 PM. These are the notes from Week 6.")).toBeVisible(),
};

/** They picked a sprint that has no class yet. The way to the notes of the one that's on is there. */
export const OfTheNextSprint: Story = {
  args: { teams: [{ ...withNotes(owls), sprint: 3, sprints: [1, 2, 3], stage: "plan", notes: [], standup: null }] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Go to the notes of Sprint 2" })).toHaveAttribute("href", "/me/sprint/standup?sprint=2");
    await expect(canvas.getByRole("link", { name: "Sprint 2 (now)" })).toHaveAttribute("href", "/me/sprint/standup?sprint=2");
  },
};

/** The new week opens by itself. */
export const OpensByItself: Story = {
  args: { teams: [withNotes({ ...owls, opens: { ...opens, wait: 0 } })] },
  play: async () => waitFor(() => expect(routerMock.refresh).toHaveBeenCalled(), { timeout: 4000 }),
};

/** An address with the week in it would keep the old one open. */
export const OpensItselfFromAnAddress: Story = {
  tags: ["!design-system"],
  args: { teams: [withNotes({ ...owls, opens: { ...opens, wait: 0 } })] },
  beforeEach: () => {
    const before = window.location.href;
    window.history.replaceState(null, "", "/me/sprint/standup?week=1");
    return () => window.history.replaceState(null, "", before);
  },
  play: async () => waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith(`/me/sprint/standup?week=${opens.week}`), { timeout: 4000 }),
};

function GetsANote(args: ComponentProps<typeof OwnPlanView>) {
  const [mine, setMine] = useState<typeof note | null>(null);
  return (
    <>
      <button type="button" onClick={() => setMine(note)}>Load again</button>
      <OwnPlanView {...args} teams={[withNotes({ ...owls, people: owls.people.map((person) => (person.you ? { ...person, note: mine } : person)) })]} />
    </>
  );
}

/** The team writes something about them while they type their own version. Their boxes stay open, with their words. */
export const KeepsTheirOwnBoxes: Story = {
  render: (args) => <GetsANote {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: "Did about you" }), "Drew the tables, and wrote down why.");
    await userEvent.click(canvas.getByRole("button", { name: "Load again" }));
    await expect(await canvas.findByText("Both stay, and yours is first.")).toBeVisible();
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Did about you" })).toHaveValue("Drew the tables, and wrote down why.");
  },
};

export const NobodyIsTpm: Story = {
  args: { teams: [withNotes({ ...owls, tpm: null })] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/Nobody is TPM in Sprint 2, so anyone on the team can write these/)).toBeVisible(),
};

/** The sprint is closed. Everyone reads, the TPM too. */
export const Closed: Story = {
  args: { teams: [{ ...withNotes({ ...owls, locked: true, tpm: { name: "Maya Okafor", you: true } }), open: { plan: false, retro: false } }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This sprint is finished, so its notes can't change/)).toBeVisible();
    await expect(canvas.getByText("Waits for a list of buildings.")).toBeVisible();
    await expect(canvas.getByText("Not filled in")).toBeVisible();
    await expect(canvas.queryByRole("group", { name: /^Standup note about/ })).toBeNull();
    await expect(canvas.queryByRole("button", { name: /Write your own version|TPM isn't here|^Save/ })).toBeNull();
  },
};

export const BeforeTheWeeksClass: Story = {
  args: { teams: [{ ...withNotes(owls), notes: [], standup: null }] },
  play: async ({ canvasElement }) => expect(within(canvasElement).getByText(/You can write them from an hour before class, on Fri, Mar 5/)).toBeVisible(),
};
