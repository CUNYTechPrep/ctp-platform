import type { Meta, StoryObj } from "@storybook/react-vite";
import { page as browser } from "vitest/browser";
import { expect, fireEvent, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { ProjectsView } from "../../app/teaching/projects/projects-view";
import { PicksView } from "../../app/teaching/projects/picks/[id]/picks-view";
import { PitchAndVote } from "../../components/pitches/pitch-and-vote";
import { PREP, type ListChange, type PersonsPicks, type PicksPage, type PitchPage, type ProjectsPage } from "../../lib/pitches/rules";

const PITCHES = "2027-02-01T22:00:00.000Z";
const VOTES = "2027-02-03T22:00:00.000Z";
const SAVED = "2027-01-30T18:00:00.000Z";
const lunch = { id: "lunch", title: "Leftover lunch", by: "Ana Lima", problem: "My office throws food away after every meeting.", audience: "Anyone who works in a big building", canDo: ["Post what's left, with a photo", "See what's near them", "Say that it's gone"], solo: false, lookingFor: "Someone who likes design" };
const laundry = { id: "laundry", title: "Laundry line", by: "Bo Chen", problem: "Nobody knows when a machine is free.", audience: "Neighbors who share a laundry room", canDo: ["See which machines are free", "Get a message when theirs is done", "Report a broken one"], solo: true, lookingFor: "" };
const lines = [{ id: "platform", title: "Platform team", about: "Build a part of this platform." }, { id: "garden", title: "Garden map", about: "" }];
const page: PitchPage = { pitches: { until: PITCHES, open: true }, votes: { until: VOTES, open: true }, own: null, vote: null, others: [{ ...lunch, changed: false }, { ...laundry, changed: false }], lines, prepAbout: PREP.about, start: null };
const vote: NonNullable<PitchPage["vote"]> = { first: "pitch:lunch", second: "choice:garden", reason: "I see this at my job every week.", teammates: "", work: ["BACK_END"], credit: "YES", updatedAt: SAVED };
const { by: _by, ...ownWords } = laundry;
const own: NonNullable<PitchPage["own"]> = { ...ownWords, updatedAt: SAVED };

const api = createFetchStub(() => jsonResponse({}));
const calls = () => (api.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> }));
/** Answers like the server does: with the page as it is now. */
/** What a story typed and didn't save is kept in the browser, so each one starts and ends without it. */
const forgetTyped = () => {
  for (const key of Object.keys(localStorage)) if (key.startsWith("ctp-pitch:")) localStorage.removeItem(key);
};

const saving = (first: PitchPage) => () => {
  forgetTyped();
  let now = first;
  const stop = api.install();
  api.spy.mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body)) as { pitch?: object | null; vote?: object };
    if (String(url).endsWith("/pitch")) now = { ...now, own: body.pitch ? ({ ...body.pitch, id: "mine", updatedAt: SAVED } as PitchPage["own"]) : null };
    else now = { ...now, vote: { ...body.vote, updatedAt: SAVED } as PitchPage["vote"] };
    return jsonResponse({ page: now });
  });
  return stop;
};

const meta = { title: "Pages/Project pitches", component: PitchAndVote, args: { itemId: "projects", userId: "maya", first: page, excuse: null }, parameters: { pathname: "/homework/week/1/project-pitches" }, beforeEach: saving(page) } satisfies Meta<typeof PitchAndVote>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Picks from one of the selects. Its list opens over the page. */
async function pick(canvas: ReturnType<typeof within>, label: string | RegExp, option: string) {
  await userEvent.click(canvas.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

/** Interview prep first: nobody asks about teammates or what to work on, and class credit gets a note. */
export const VotingForInterviewPrep: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", { name: /Who you'd like on your team/ }), "Ana");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await pick(canvas, "Your first choice", PREP.title);
    await expect(canvas.queryByRole("textbox", { name: /Who you'd like on your team/ })).toBeNull();
    await expect(canvas.queryByRole("group", { name: "What you want to work on" })).toBeNull();
    await pick(canvas, "Your second choice", "Platform team");
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "Interviews in March.");
    await userEvent.click(canvas.getByRole("radio", { name: "Yes" }));
    await expect(canvas.getByText(/Class credit needs a project/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(calls()[0]!.body.vote).toEqual({ first: "prep", second: "choice:platform", reason: "Interviews in March.", teammates: "", work: [], credit: "YES" });
  },
};

/** They voted for interview prep and then pitched, so nobody asked yet what they want to work on. */
export const PitchedAfterInterviewPrep: Story = {
  args: { first: { ...page, own, vote: { ...vote, first: "prep", second: null, work: [] } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You have a pitch now, so say what you want to work on too.")).toBeVisible();
    await expect(canvas.getByRole("group", { name: "What you want to work on" })).toBeVisible();
  },
};

/** Someone who hasn't done either. Each thing that's missing is named under its own box. */
export const Voting: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/A first choice isn't promised/)).toBeVisible();
    await expect(canvas.getByText("Pitched by Ana Lima")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(canvas.getByRole("combobox", { name: "Your first choice" })).toHaveAccessibleDescription("Pick one.");
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Your first choice" })).toHaveFocus());
    await expect(canvas.getByText("Pick at least one.")).toBeVisible();
    await expect(canvas.getByRole("checkbox", { name: "Front end" })).toHaveAccessibleDescription("Pick at least one.");
    await expect(canvas.getByRole("radiogroup", { name: "Do you need this project for class credit?" })).toHaveAccessibleDescription("Pick one.");

    await pick(canvas, "Your first choice", "Leftover lunch, by Ana Lima");
    await userEvent.click(canvas.getByRole("combobox", { name: "Your second choice" }));
    // What's first can't be second too.
    await expect(screen.queryByRole("option", { name: "Leftover lunch, by Ana Lima" })).toBeNull();
    await userEvent.click(await screen.findByRole("option", { name: "Platform team" }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "It happens at my job.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("radio", { name: "Not sure yet" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(canvas.getByText("Your vote is turned in. You can change it until Wednesday, February 3 at 5:00 PM.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
    await expect(calls()).toEqual([{ url: "/api/homework/items/projects/vote", body: { openedBy: "maya", expected: null, vote: { first: "pitch:lunch", second: "choice:platform", reason: "It happens at my job.", teammates: "", work: ["FRONT_END"], credit: "NOT_SURE" } } }]);
  },
};

/** Making the second choice the first switches the two. */
export const SwitchingChoices: Story = {
  args: { first: { ...page, vote } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pick(canvas, "Your first choice", "Garden map");
    await expect(canvas.getByRole("combobox", { name: "Your first choice" })).toHaveTextContent("Garden map");
    await expect(canvas.getByRole("combobox", { name: "Your second choice" })).toHaveTextContent("Leftover lunch, by Ana Lima");
    await expect(canvas.getByText("Your two choices switched places.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(calls()[0]!.body.vote).toMatchObject({ first: "choice:garden", second: "pitch:lunch" });
    await expect(canvas.queryByText("Your two choices switched places.")).toBeNull();
  },
};

/** Without a first choice there's nothing to switch, so the second one is empty again. */
export const SecondBecomesFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pick(canvas, "Your second choice", "Garden map");
    await pick(canvas, "Your first choice", "Garden map");
    await expect(canvas.getByRole("combobox", { name: "Your second choice" })).toHaveTextContent("Pick one");
    await expect(canvas.getByText("That was your second choice, so pick another second one.")).toBeVisible();
  },
};

const LONG = "A map of every community garden with room for volunteers, and what grows there";
const NO_SPACES = "NeighborhoodgardenvolunteeringcalendarandmapforeveryoneinthewholecityofNewYorkok";
/** The longest titles on a phone. They wrap, and nothing goes past the screen. */
export const LongTitlesOnAPhone: Story = {
  args: { first: { ...page, lines: [{ id: "garden", title: LONG, about: "" }, { id: "word", title: NO_SPACES, about: "" }], vote: { ...vote, first: "choice:garden", second: "choice:word" } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { innerWidth, innerHeight } = window;
    await browser.viewport(375, 812);
    try {
      await waitFor(() => expect(window.innerWidth).toBe(375));
      const onScreen = (element: Element) => {
        const { left, right } = element.getBoundingClientRect();
        return left >= 0 && right <= 375;
      };
      const fits = (element: Element) => onScreen(element) && element.scrollWidth <= element.clientWidth;
      const first = canvas.getByRole("combobox", { name: "Your first choice" });
      for (const box of [first, canvas.getByRole("combobox", { name: "Your second choice" })]) {
        await expect(fits(box)).toBe(true);
        // More than one line, and all of it shows.
        await expect(box.offsetHeight).toBeGreaterThan(50);
        const words = box.querySelector("span")!;
        await expect(words.scrollHeight).toBeLessThanOrEqual(words.clientHeight + 1);
      }
      await userEvent.click(first);
      const list = await screen.findByRole("listbox");
      await waitFor(() => expect(list.offsetWidth).toBe(first.offsetWidth));
      await expect(onScreen(list)).toBe(true);
      for (const option of within(list).getAllByRole("option")) await expect(fits(option)).toBe(true);
      await expect(within(list).getByRole("option", { name: NO_SPACES }).offsetHeight).toBeGreaterThan(40);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    } finally {
      await browser.viewport(innerWidth, innerHeight);
    }
  },
};

/** No answer comes, like on bad wifi. After 15 seconds the form can be used again, with everything still in it. */
export const NoAnswer: Story = {
  beforeEach: () => {
    const stop = api.install();
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const limit = spyOn(AbortSignal, "timeout").mockImplementation((ms) => timeout(ms / 100));
    api.spy.mockImplementation((_url, init) => new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason))));
    return () => {
      limit.mockRestore();
      stop();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await expect(canvas.queryByText(/This isn't saved yet/)).toBeNull();
    await userEvent.type(why, "It happens at my job.");
    await expect(canvas.getByText("This isn't saved yet. Press Turn in my vote to save it.")).toBeVisible();
    await pick(canvas, "Your first choice", "Platform team");
    await pick(canvas, "Your second choice", "Garden map");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("radio", { name: "No" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("this may not be saved. What you wrote is still here.");
    await expect(AbortSignal.timeout).toHaveBeenCalledWith(15_000);
    await expect(canvas.queryByText(/This isn't saved yet/)).toBeNull();
    await expect(why).toHaveValue("It happens at my job.");
    await expect(why).not.toHaveAttribute("readonly");
    await expect(canvas.getByRole("button", { name: "Turn in my vote" })).toBeEnabled();
  },
};

/** A new pitch starts with what they wrote before. After it they can vote for one backup. */
export const Pitching: Story = {
  args: { first: { ...page, start: { title: "Your idea", body: "My aunt writes every repair on paper." } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The form is long, so it opens when they press for it.
    await expect(canvas.queryByRole("form", { name: "Your pitch" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Write a pitch" }));
    const form = within(canvas.getByRole("form", { name: "Your pitch" }));
    await waitFor(() => expect(form.getByRole("textbox", { name: "Title" })).toHaveFocus());
    await expect(form.getByRole("textbox", { name: "The problem" })).toHaveValue("My aunt writes every repair on paper.");
    await userEvent.click(form.getByRole("button", { name: "Turn in my pitch" }));
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveAccessibleDescription("Give it a title.");
    await waitFor(() => expect(form.getByRole("textbox", { name: "Title" })).toHaveFocus());
    await expect(calls()).toEqual([]);
    await expect(form.getByRole("textbox", { name: "Title" })).toBeRequired();

    await userEvent.type(form.getByRole("textbox", { name: "Title" }), "Repair shop");
    // Only what they changed isn't wrong anymore.
    await expect(form.queryByText("Give it a title.")).toBeNull();
    await expect(form.getByRole("textbox", { name: "Who it's for" })).toBeInvalid();
    await userEvent.type(form.getByRole("textbox", { name: "Who it's for" }), "Small shops");
    await expect(form.getByText("This isn't saved yet. Press Turn in my pitch to save it.")).toBeVisible();
    for (const [index, thing] of ["Add a job", "Look one up", "Say it's done"].entries()) await userEvent.type(form.getByRole("textbox", { name: `Thing ${index + 1}` }), thing);
    await userEvent.click(form.getByRole("switch", { name: "I want to build this alone" }));
    await expect(form.queryByRole("textbox", { name: "Who you're looking for" })).toBeNull();
    await userEvent.click(form.getByRole("button", { name: "Turn in my pitch" }));
    await expect(await canvas.findByText("Your pitch is saved.")).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Your backup, in case your pitch isn't picked" })).toBeVisible();
    await expect(canvas.queryByRole("combobox", { name: "Your second choice" })).toBeNull();
    await expect(form.getByRole("button", { name: "Save my changes" })).toBeDisabled();
    await expect(calls()[0]!.body).toMatchObject({ expected: null, pitch: { title: "Repair shop", solo: true, lookingFor: "", canDo: ["Add a job", "Look one up", "Say it's done"] } });
  },
};

export const Withdrawing: Story = {
  args: { first: { ...page, own, others: page.others.slice(0, 1) } },
  beforeEach: saving({ ...page, own, others: page.others.slice(0, 1) }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Withdraw your pitch?" }));
    await waitFor(() => expect(dialog.getByText(/this homework won't be turned in anymore/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. This homework isn't turned in anymore.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
    await expect(calls()[0]!.body).toEqual({ openedBy: "maya", expected: SAVED, pitch: null });
  },
};

/** Their backup moves up, so the form asks for a second choice right away. */
export const WithdrawingWithAVote: Story = {
  args: { first: { ...page, own, others: page.others.slice(0, 1), vote: { ...vote, second: null, reason: "" } } },
  beforeEach: saving({ ...page, own, others: page.others.slice(0, 1), vote: { ...vote, second: null, reason: "" } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your pitch and your vote are turned in. You can change your pitch until Monday, February 1 at 5:00 PM, and your vote until Wednesday, February 3 at 5:00 PM.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. Your backup is your first choice now. Pick a second one, say why, and save.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByText("Your vote needs a second choice now. Pick one, say why, and save.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(canvas.getByText("Pick a second choice too.")).toBeVisible();
  },
};

/** They voted for two projects before they pitched, so both choices are still there. */
export const WithdrawingWithTwoChoices: Story = {
  args: { first: { ...page, own, vote } },
  beforeEach: saving({ ...page, own, vote }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. Your vote still counts, so you don't have to pick again.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.queryByText(/Pick a second one/)).toBeNull();
    await expect(canvas.getByRole("combobox", { name: /Your second choice/ })).toBeVisible();
  },
};

const typedPitch = { title: "Bike repair", problem: "Every shop is full.", audience: "", canDo: ["", "", ""], solo: false, lookingFor: "" };
const keep = (part: "pitch" | "vote", from: string | null, boxes: object) => localStorage.setItem(`ctp-pitch:maya:projects:${part}`, JSON.stringify({ at: new Date().toISOString(), from, until: null, boxes }));

/** They typed half a pitch and closed the tab. It's back in the boxes, and still not saved. */
export const TypedBefore: Story = {
  beforeEach: () => {
    const stop = saving(page)();
    keep("pitch", null, typedPitch);
    return () => {
      stop();
      forgetTyped();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/^We put back what you typed here on .* It isn't saved yet\.$/)).toBeVisible();
    const title = canvas.getByRole("textbox", { name: "Title" });
    await expect(title).toHaveValue("Bike repair");
    await userEvent.type(title, " club");
    await waitFor(() => expect(localStorage.getItem("ctp-pitch:maya:projects:pitch")).toContain("Bike repair club"));
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(title).toHaveValue("");
    await waitFor(() => expect(localStorage.getItem("ctp-pitch:maya:projects:pitch")).toBeNull());
    await expect(calls()).toEqual([]);
  },
};

/** They typed something, and then saved another version somewhere else. What's saved stays in the boxes until they ask. */
export const TypedBeforeANewerSave: Story = {
  args: { first: { ...page, vote } },
  beforeEach: () => {
    const stop = saving({ ...page, vote })();
    const { updatedAt: _at, ...boxes } = vote;
    keep("vote", null, { ...boxes, reason: "An older reason." });
    return () => {
      stop();
      forgetTyped();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await expect(await canvas.findByText(/^This browser still has something you typed on/)).toBeVisible();
    await expect(why).toHaveValue(vote.reason);
    await userEvent.click(canvas.getByRole("button", { name: "Look at what I typed" }));
    await expect(why).toHaveValue("An older reason.");
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await waitFor(() => expect(localStorage.getItem("ctp-pitch:maya:projects:vote")).toBeNull());
    await expect(canvas.queryByText(/We put back/)).toBeNull();
  },
};

/** A pitch they voted for changed, and their second choice is gone. */
export const PickIsGone: Story = {
  args: { first: { ...page, vote: { ...vote, second: "pitch:withdrawn" }, others: [{ ...lunch, changed: true }] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Changed since you voted for it")).toBeVisible();
    await expect(canvas.getByText(/Something you picked isn't on the list anymore/)).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Your second choice" })).toHaveTextContent("Pick one");
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(canvas.getByText("Pick a second choice too.")).toBeVisible();
  },
};

/** Another tab saved a newer vote. What they have here stays, so they can copy it. */
export const TwoTabs: Story = {
  args: { first: { ...page, vote } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message, page: { ...page, vote: { ...vote, reason: "From the other tab", updatedAt: VOTES } } }, 409));
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await userEvent.type(why, " Really.");
    await expect(canvas.getByText("This isn't saved yet. Press Save my changes to save it.")).toBeVisible();
    for (const time of [1, 2]) {
      await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
      await waitFor(() => expect(calls()).toHaveLength(time));
      await expect(await canvas.findByRole("alert")).toHaveTextContent(message);
    }
    await expect(why).toHaveValue("I see this at my job every week. Really.");
    // Trying again doesn't save over the other tab.
    await expect(calls().map(({ body }) => body.expected)).toEqual([SAVED, SAVED]);
  },
};

/** Another tab saved a newer pitch while they vote here. The form of the pitch still has the old words, so saving it can't go over the new ones. */
export const OnePartFromAnotherTab: Story = {
  args: { first: { ...page, own, vote: { ...vote, second: null } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Change my pitch" }));
    api.spy.mockImplementation(async () => jsonResponse({ page: { ...page, own: { ...own, title: "From the other tab", updatedAt: VOTES }, vote: { ...vote, second: null, reason: "I live there.", updatedAt: PITCHES } } }));
    const why = canvas.getByRole("textbox", { name: "Why this one? (optional)" });
    await userEvent.clear(why);
    await userEvent.type(why, "I live there.");
    await userEvent.click(within(canvas.getByRole("form", { name: "Your vote" })).getByRole("button", { name: "Save my changes" }));
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(canvas.getByText("You changed your pitch in another tab or on another device. Reload the page to see the newest.")).toBeVisible();
    const form = within(canvas.getByRole("form", { name: "Your pitch" }));
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveValue("Laundry line");
    await userEvent.type(form.getByRole("textbox", { name: "Title" }), " two");
    await userEvent.click(form.getByRole("button", { name: "Save my changes" }));
    await waitFor(() => expect(calls()).toHaveLength(2));
    await expect(calls()[1]!.body.expected).toBe(SAVED);
  },
};

/** They withdraw their pitch while their vote is still being saved. The answer about the vote comes last, and is from before the withdrawal. */
export const AnOlderAnswerComesLast: Story = {
  args: { first: { ...page, own, vote: { ...vote, second: null } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let answerVote = () => {};
    api.spy.mockImplementation((url) => {
      if (String(url).endsWith("/pitch")) return Promise.resolve(jsonResponse({ page: { ...page, own: null, vote: { ...vote, second: null } } }));
      return new Promise((resolve) => (answerVote = () => resolve(jsonResponse({ page: { ...page, own, vote: { ...vote, second: null, reason: "I live there.", updatedAt: PITCHES } } }))));
    });
    const why = canvas.getByRole("textbox", { name: "Why this one? (optional)" });
    await userEvent.clear(why);
    await userEvent.type(why, "I live there.");
    await userEvent.click(within(canvas.getByRole("form", { name: "Your vote" })).getByRole("button", { name: "Save my changes" }));
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Withdraw your pitch?" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Withdraw my pitch" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    answerVote();
    await expect(await canvas.findByText("Your vote is saved.")).toBeVisible();
    await expect(canvas.getByText(/^Your vote is turned in/)).toBeVisible();
    await expect(canvas.queryByText(/in another tab/)).toBeNull();
  },
};

/** The first answer got lost, so they don't know that their pitch arrived. By the next try pitches are closed, and the page says that it's in. */
export const ItWasSavedAfterAll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Votes are closed in your section now, so this wasn't saved.", page: { ...page, own, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } } }, 409));
    await pick(canvas, "Your first choice", "Platform team");
    await pick(canvas, "Your second choice", "Garden map");
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "I like it.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "AI features" }));
    await userEvent.click(canvas.getByRole("radio", { name: "No" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Votes are closed");
    await expect(canvas.getByText("Your pitch is turned in. Votes are closed, so nothing can change anymore.")).toBeVisible();
    await expect(canvas.queryByText(/you have neither/)).toBeNull();
  },
};

export const OnlyVotesOpen: Story = {
  args: { first: { ...page, pitches: { until: PITCHES, open: false }, own } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("form", { name: "Your pitch" })).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Laundry line", level: 3 })).toBeVisible();
    await expect(canvas.getByRole("form", { name: "Your vote" })).toBeVisible();
  },
};

/** Votes closed while the page was open. What they typed can still be copied. */
export const ClosingWhileOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const closed = { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } };
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Votes are closed in your section now, so this wasn't saved.", page: closed }, 409));
    await pick(canvas, "Your first choice", "Platform team");
    await pick(canvas, "Your second choice", "Garden map");
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "I like it.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "AI features" }));
    await userEvent.click(canvas.getByRole("radio", { name: "No" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my vote" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Votes are closed");
    await expect(canvas.getByRole("textbox", { name: "Why your first choice?" })).toHaveValue("I like it.");
    await expect(canvas.queryByRole("button", { name: "Turn in my vote" })).toBeNull();
  },
};

export const Closed: Story = { args: { first: { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false }, vote } } };
export const ClosedWithNothing: Story = { args: { first: { ...page, pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } } } };
/** They asked to be excused, and the answer was no. It's closed, so late work isn't possible. */
export const ClosedAndNotExcused: Story = {
  args: { ...ClosedWithNothing.args, excuse: { status: "DECLINED", reason: "I was away." } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your request to be excused wasn't approved, and this one is closed. Talk to your TA or instructor.")).toBeVisible();
    await expect(canvas.queryByText(/late work counts/)).toBeNull();
  },
};

export const ClosedAndExcused: Story = {
  args: { ...ClosedWithNothing.args, excuse: { status: "APPROVED", reason: "" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("You're excused from this one.")).toBeVisible();
    await expect(canvas.queryByText(/still turn/)).toBeNull();
  },
};

/** While votes are open, a no still leaves time to turn it in. */
export const OpenAndNotExcused: Story = {
  args: { excuse: { status: "DECLINED", reason: "I was away." } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/You can still turn this in until votes close/)).toBeVisible();
  },
};

/** Before anyone pitched, and before the instructor filled the list. */
export const NothingYet: Story = { args: { first: { ...page, others: [], lines: [], pitches: { until: null, open: true }, votes: { until: null, open: true } } } };

export const ForATa: Story = {
  args: { looking: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("form")).toBeNull();
    await expect(canvas.queryByRole("heading", { name: "Your vote" })).toBeNull();
  },
};

// --- The instructor's list ---------------------------------------------------------

const sections = [{ slug: "friday", name: "Friday 3:00 PM" }, { slug: "tuesday", name: "Tuesday 6:00 PM" }];
const projects: ProjectsPage = {
  section: { id: "friday", name: "Friday 3:00 PM", slug: "friday" },
  mayChange: true,
  picksHref: "/teaching/projects/picks/friday",
  item: { title: "Pitch or vote for a project", week: 1, slug: "project-pitches", out: true },
  dates: { pitches: PITCHES, votes: VOTES, open: { pitches: true, votes: true }, set: true, clocks: { pitches: "2027-02-01T17:00", votes: "2027-02-03T17:00" } },
  lines: [
    { ...lines[0]!, hidden: false, updatedAt: SAVED, pickedBy: [{ name: "Cy Patel", rank: 1, away: false }, { name: "Dee Moss", rank: 2, away: true }] },
    { ...lines[1]!, hidden: true, updatedAt: SAVED, pickedBy: [] },
  ],
  prep: { about: PREP.about, saved: null, pickedBy: [{ name: "Fay Reed", rank: 1, away: false }] },
  pitches: [lunch, laundry],
  copyFrom: [],
};
const changes = () => calls().map(({ body }) => body as unknown as ListChange);

export const TheList: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async (_url, init) => {
      const change = JSON.parse(String(init?.body)) as ListChange;
      if (change.do === "add") return jsonResponse({ page: { ...projects, lines: [...projects.lines, { id: "new", title: change.title, about: change.about, hidden: false, updatedAt: SAVED, pickedBy: [] }] } });
      return jsonResponse({ page: projects });
    });
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("First choice of 1: Cy Patel")).toBeVisible();
    await expect(canvas.getByText("Second choice of 1: Dee Moss (not in this section now)")).toBeVisible();
    // It has votes, so it can only be hidden.
    await expect(canvas.queryByRole("button", { name: "Delete Platform team" })).toBeNull();
    await expect(canvas.getByRole("button", { name: "Delete Garden map" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Add a choice" }));
    await userEvent.click(canvas.getByRole("button", { name: "Add to the list" }));
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveAccessibleDescription("Give it a title.");
    await userEvent.type(canvas.getByRole("textbox", { name: "Title" }), "Bike shop");
    await userEvent.click(canvas.getByRole("button", { name: "Add to the list" }));
    await expect(await canvas.findByText("Bike shop is on the list. You can add another one.")).toBeVisible();
    // It's empty and ready for the next one.
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveValue("");
    await expect(canvas.getByRole("textbox", { name: "Title" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Done" }));
    await expect(canvas.queryByRole("form", { name: "A new choice" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Move down Platform team" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Show Garden map" }));
    await waitFor(() => expect(changes()).toEqual([{ do: "add", title: "Bike shop", about: "" }, { do: "move", id: "platform", by: 1 }, { do: "hide", id: "garden", hidden: false }]));
  },
};

let answerLater = () => {};
const long = { ...projects, lines: ["One", "Two", "Three", "Four"].map((title) => ({ id: title.toLowerCase(), title, about: "", hidden: false, updatedAt: SAVED, pickedBy: [] })) };
/** The row says where it is now, and the button they pressed keeps the focus. At the top there's no Move up, so it's on Move down. */
export const MovingAChoice: StoryObj = {
  render: () => <ProjectsView sections={sections} first={long} />,
  beforeEach: () => {
    const stop = api.install();
    let now = long.lines;
    api.spy.mockImplementation(async (_url, init) => {
      const change = JSON.parse(String(init?.body)) as Extract<ListChange, { do: "move" | "hide" }>;
      if (change.do === "hide") now = now.map((line) => (line.id === change.id ? { ...line, hidden: change.hidden } : line));
      if (change.do === "hide") return jsonResponse({ page: { ...long, lines: now } });
      const at = now.findIndex(({ id }) => id === change.id);
      const rest = now.filter(({ id }) => id !== change.id);
      const to = change.by === "top" ? 0 : at + change.by;
      now = [...rest.slice(0, to), now[at]!, ...rest.slice(to)];
      return jsonResponse({ page: { ...long, lines: now } });
    });
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Move up Four" }));
    await expect(await canvas.findByText("Four is number 3 of 4 now.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move up Four" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Move to the top Four" }));
    await expect(await canvas.findByText("Four is number 1 of 4 now.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move down Four" })).toHaveFocus());
    // They stay on the button they pressed, and don't go back to the one they moved it with.
    await userEvent.click(canvas.getByRole("button", { name: "Hide Four" }));
    await expect(await canvas.findByText("Four is hidden.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Show Four" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Move down One" }));
    await expect(await canvas.findByText("One is number 3 of 4 now.")).toBeVisible();
    await expect(canvas.queryByText(/^Four is number/)).toBeNull();
    await expect(changes()).toEqual([{ do: "move", id: "four", by: -1 }, { do: "move", id: "four", by: "top" }, { do: "hide", id: "four", hidden: true }, { do: "move", id: "one", by: 1 }]);
  },
};

/** When it's slow and they went on to something else, they stay there. */
export const HidingWhileTheyGoOn: StoryObj = {
  render: () => <ProjectsView sections={sections} first={long} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(() => new Promise((answer) => { answerLater = () => answer(jsonResponse({ page: { ...long, lines: long.lines.map((line) => (line.id === "four" ? { ...line, hidden: true } : line)) } })); }));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Hide Four" }));
    canvas.getByRole("button", { name: "Hide One" }).focus();
    answerLater();
    await expect(await canvas.findByText("Four is hidden.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Hide One" })).toHaveFocus();
  },
};

const changed = (next: ProjectsPage) => () => {
  const stop = api.install();
  api.spy.mockImplementation(async () => jsonResponse({ page: next }));
  return stop;
};
const platformHidden = { ...projects, lines: projects.lines.map((line) => ({ ...line, hidden: true })) };

/** Someone picked it, so it asks first. Whoever isn't in the section now has nothing to pick again. */
export const HidingAPick: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: changed(platformHidden),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Hide Platform team" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Hide Platform team?" }));
    await waitFor(() => expect(dialog.getByText("Cy Patel picked it. They have to pick again, and the platform doesn't tell them.")).toBeVisible());
    await expect(changes()).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Hide it" }));
    await expect(await canvas.findByText("Platform team is hidden.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(changes()).toEqual([{ do: "hide", id: "platform", hidden: true }]);
  },
};

export const HidingAPickAfterVotesClosed: StoryObj = {
  render: () => <ProjectsView sections={sections} first={{ ...projects, dates: { ...projects.dates, open: { pitches: false, votes: false } } }} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Votes closed Wednesday, February 3 at 5:00 PM. The homework was due then.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Hide Platform team" }));
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/Votes are closed, so they can't pick again/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Keep it on the list" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(changes()).toEqual([]);
  },
};

/** Nobody picked it, so it's hidden right away. Show brings it back. */
export const HidingWhatNobodyPicked: StoryObj = {
  render: () => <ProjectsView sections={sections} first={{ ...projects, lines: [{ ...projects.lines[1]!, hidden: false }] }} />,
  beforeEach: changed(projects),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Hide Garden map" }));
    await expect(await canvas.findByText("Garden map is hidden.")).toBeVisible();
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
};

export const EditingAChoice: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "The list has a choice with that title already.", page: projects }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Edit Platform team" }));
    const form = within(canvas.getByRole("form", { name: "Edit Platform team" }));
    await userEvent.clear(form.getByRole("textbox", { name: "Title" }));
    await userEvent.type(form.getByRole("textbox", { name: "Title" }), "Garden map");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(await form.findByRole("alert")).toHaveTextContent("The list has a choice with that title already.");
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveValue("Garden map");
    await userEvent.click(form.getByRole("button", { name: "Cancel" }));
    await expect(changes()).toEqual([{ do: "edit", id: "platform", expected: SAVED, title: "Garden map", about: "Build a part of this platform." }]);
  },
};

/** Every list has it, so only what it says can change. */
export const EditingInterviewPrep: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => jsonResponse({ page: { ...projects, prep: { ...projects.prep, about: "Mock interviews on Mondays.", saved: "Mock interviews on Mondays." } } }));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: `Delete ${PREP.title}` })).toBeNull();
    await expect(canvas.queryByRole("button", { name: `Hide ${PREP.title}` })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: `Edit the description of ${PREP.title}` }));
    const form = within(canvas.getByRole("form", { name: `Edit ${PREP.title}` }));
    await expect(form.queryByRole("textbox", { name: "Title" })).toBeNull();
    const about = form.getByRole("textbox", { name: "Short description (optional)" });
    await userEvent.clear(about);
    await userEvent.type(about, "Mock interviews on Mondays.");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByText("Mock interviews on Mondays.")).toBeVisible();
    await expect(changes()).toEqual([{ do: "prep", about: "Mock interviews on Mondays.", expected: null }]);
  },
};

export const ChangingTheDates: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "validation", message: "Votes can't close before pitches do.", page: projects }, 422));
    await userEvent.click(canvas.getByRole("button", { name: "Change the dates" }));
    await expect(canvas.getByLabelText("Pitches close")).toHaveValue("2027-02-01T17:00");
    await userEvent.click(canvas.getByRole("button", { name: "Save the dates" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Votes can't close before pitches do.");
    await expect(changes()).toEqual([{ do: "dates", pitches: "2027-02-01T17:00", votes: "2027-02-03T17:00" }]);
  },
};

/** A date that's over closes it right away, so it says so before Save. */
export const ADateInThePast: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: changed({ ...projects, dates: { pitches: "2026-01-05T22:00:00.000Z", votes: "2026-01-06T22:00:00.000Z", open: { pitches: false, votes: false }, set: true, clocks: { pitches: "2026-01-05T17:00", votes: "2026-01-06T17:00" } } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Change the dates" }));
    await expect(canvas.queryByText(/in the past/)).toBeNull();
    fireEvent.change(canvas.getByLabelText("Pitches close"), { target: { value: "2026-01-05T17:00" } });
    await expect(canvas.getByText("That's in the past, so pitches close as soon as you save. The pitches that are in stay on the list.")).toBeVisible();
    await expect(canvas.queryByText(/so votes close/)).toBeNull();
    fireEvent.change(canvas.getByLabelText("Votes close"), { target: { value: "2026-01-06T17:00" } });
    await expect(canvas.getByText("That's in the past, so votes close as soon as you save. Whoever turned it in after that time shows as late.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save the dates" }));
    await expect(await canvas.findByText("Votes closed Tuesday, January 6 at 5:00 PM. The homework was due then.")).toBeVisible();
    await expect(canvas.getByText("Pitches closed Monday, January 5 at 5:00 PM.")).toBeVisible();
  },
};

/** Something broke on the way back, so nobody knows whether it was saved. */
export const AnAnswerWithoutWords: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: changed(projects),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => new Response("Internal error", { status: 500 }));
    await userEvent.click(canvas.getByRole("button", { name: "Show Garden map" }));
    await expect(await canvas.findByText(/we can't tell if that was saved/)).toBeVisible();
    await expect(canvas.queryByText(/That wasn't saved/)).toBeNull();
  },
};

/** Someone else saves dates and a choice while both are open here. What they typed stays, and the save names the choice they started from. */
export const SomeoneElseSavesToo: StoryObj = {
  render: () => <ProjectsView sections={sections} first={projects} />,
  beforeEach: changed({ ...projects, dates: { ...projects.dates, clocks: { pitches: "2027-02-02T17:00", votes: "2027-02-04T17:00" } }, lines: projects.lines.map((line) => ({ ...line, about: "Their words.", updatedAt: VOTES })) }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Change the dates" }));
    fireEvent.change(canvas.getByLabelText("Votes close"), { target: { value: "2027-02-05T17:00" } });
    await userEvent.click(canvas.getByRole("button", { name: "Edit Platform team" }));
    await userEvent.click(canvas.getByRole("button", { name: "Show Garden map" }));
    await expect(await canvas.findByText("Garden map is on the list again.")).toBeVisible();
    await expect(canvas.getByLabelText("Votes close")).toHaveValue("2027-02-05T17:00");
    const form = within(canvas.getByRole("form", { name: "Edit Platform team" }));
    await expect(form.getByRole("textbox", { name: "Short description (optional)" })).toHaveValue("Build a part of this platform.");
    await userEvent.type(form.getByRole("textbox", { name: "Title" }), " A");
    await userEvent.click(form.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(changes()).toHaveLength(2));
    await expect(changes()[1]).toMatchObject({ do: "edit", expected: SAVED });
  },
};

export const CopyingAList: StoryObj = {
  render: () => <ProjectsView sections={sections} first={{ ...projects, lines: [], pitches: [], dates: { ...projects.dates, set: false }, copyFrom: [{ id: "tuesday", name: "Tuesday 6:00 PM", count: 4 }] }} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => jsonResponse({ page: projects }));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/You haven't set these yet/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Copy a list: Tuesday 6:00 PM" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copy it" }));
    await expect(await canvas.findByText("The list is copied.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(changes()).toEqual([{ do: "copy", from: "tuesday" }]);
  },
};

/** Someone else filled this list meanwhile, so nothing is left to copy. The page still says why it wasn't copied. */
export const CopyingAListTooLate: StoryObj = {
  render: CopyingAList.render,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "This list isn't empty anymore, so nothing was copied.", page: projects }, 409));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Copy a list: Tuesday 6:00 PM" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copy it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(await canvas.findByText("This list isn't empty anymore, so nothing was copied.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Copy a list: Tuesday 6:00 PM" })).toBeNull();
  },
};

/** A TA reads the list, and gets no votes and nothing to change. */
export const TheListForATa: StoryObj = {
  render: () => <ProjectsView sections={sections.slice(0, 1)} first={{ ...projects, mayChange: false, picksHref: null, lines: projects.lines.map((line) => ({ ...line, pickedBy: null })), prep: { ...projects.prep, pickedBy: null } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("link", { name: "What everyone picked" })).toBeNull();
    await expect(canvas.queryByText(/Cy Patel|Fay Reed/)).toBeNull();
  },
};

// --- What everyone picked ------------------------------------------------------------

const lunchPick = { key: "pitch:lunch", title: lunch.title, by: lunch.by, off: null } as const;
const platformPick = { key: "choice:platform", title: "Platform team", by: null, off: null } as const;
const prepPick = { key: "prep", title: PREP.title, by: null, off: null } as const;
const gonePick = { key: "pitch:gone", title: "A pitch that was withdrawn", by: "Dee Moss", off: "withdrawn" } as const;
const someone = (name: string, more: Partial<PersonsPicks> = {}): PersonsPicks => ({ userId: name.split(" ")[0]!.toLowerCase(), name, picks: [null, null], pitched: false, creditNeedsProject: false, vote: null, teams: [], ...more });
const picks: PicksPage = {
  section: projects.section,
  item: { title: "Pitch or vote for a project" },
  votesUntil: VOTES,
  votesOpen: false,
  people: [
    someone("Cy Patel", { picks: [lunchPick, gonePick], vote: { reason: "I see this at my job.", teammates: "Someone who likes design", work: ["BACK_END", "AI"], credit: "YES" } }),
    someone("Ana Lima", { picks: [lunchPick, null], pitched: true, teams: ["Night Owls"] }),
    someone("Eli Stone"),
    someone("Fay Reed", { picks: [prepPick, platformPick], creditNeedsProject: true, vote: { reason: "I have interviews in March.", teammates: "", work: [], credit: "YES" } }),
  ],
  totals: [{ ...lunchPick, first: 2, second: 0 }, { ...gonePick, first: 0, second: 1 }, { ...platformPick, first: 0, second: 1 }, { ...prepPick, first: 1, second: 0 }],
  teams: [{ id: "owls", name: "Night Owls", members: 1, noProject: false }, { id: "trains", name: "Late Trains", members: 0, noProject: false }],
  unassigned: null,
  place: { cohortId: "c12", term: "SPRING", track: "WEB_DEV" },
  teamsHref: "/teaching/teams",
  listHref: "/teaching/projects?section=friday",
};

const picksChange = () => {
  const stop = api.install();
  api.spy.mockImplementation(async () => jsonResponse({ ok: true }));
  return stop;
};

/** Adding goes on to the next person without a team, and Undo is next to the answer. */
export const PuttingPeopleOnTeams: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: picksChange,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pick(canvas, "Put on a team Cy Patel", "Late Trains, 0 of 5");
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    // Ana has a team already.
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Put on a team Eli Stone" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("button", { name: "Undo for Cy Patel" }));
    await expect(await canvas.findByText("Cy Patel isn't on Late Trains anymore.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Put on a team Cy Patel" })).toHaveFocus());
    await expect(calls().map(({ body }) => body as unknown)).toEqual([{ teamId: "trains", userId: "cy", member: true }, { teamId: "trains", userId: "cy", member: false }]);
  },
};

/** When it can't take someone off again, Undo stays. */
export const UndoTwice: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: picksChange,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await pick(canvas, "Put on a team Cy Patel", "Late Trains, 0 of 5");
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    const undo = await canvas.findByRole("button", { name: "Undo for Cy Patel" });
    api.spy.mockImplementationOnce(async () => jsonResponse({ message: "That wasn't saved. Try again in a moment." }, 500));
    await userEvent.click(undo);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("That wasn't saved.");
    await userEvent.click(canvas.getByRole("button", { name: "Undo for Cy Patel" }));
    await expect(await canvas.findByText("Cy Patel isn't on Late Trains anymore.")).toBeVisible();
  },
};

/** The filters, and the names above that go to someone's card, also when the filter leaves them out. */
export const FindingSomeone: StoryObj = {
  render: () => <PicksView page={picks} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = () => canvas.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
    await userEvent.click(canvas.getByRole("button", { name: "No team yet (3)" }));
    await expect(cards()).toEqual(["Cy Patel", "Eli Stone", "Fay Reed"]);
    await userEvent.click(canvas.getByRole("button", { name: "Needs class credit (2)" }));
    await expect(cards()).toEqual(["Cy Patel", "Fay Reed"]);
    await userEvent.click(canvas.getByRole("button", { name: "No pitch or vote (1)" }));
    await expect(cards()).toEqual(["Eli Stone"]);
    const lunchRow = within(canvas.getByRole("row", { name: /Leftover lunch/ }));
    await userEvent.click(lunchRow.getByRole("link", { name: "Cy Patel" }));
    await waitFor(() => expect(canvas.getByRole("listitem", { name: "Cy Patel" })).toHaveFocus());
    await expect(canvas.getByRole("button", { name: "Everyone (4)" })).toHaveAttribute("aria-pressed", "true");
  },
};

export const WhatEveryonePicked: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("Not on the list now: withdrawn")[0]).toBeVisible();
    await expect(canvas.getByText(/^One fellow has no pitch and no vote yet:/)).toHaveTextContent("Eli Stone.");
    await expect(canvas.getByText("1 of 4 have a team.")).toBeVisible();
    // Interview prep is a group of its own, and class credit next to it is pointed out.
    const prep = within(canvas.getByRole("region", { name: PREP.title }));
    await expect(prep.getByRole("heading", { name: "Fay Reed" })).toBeVisible();
    await expect(prep.queryByRole("heading", { name: "Cy Patel" })).toBeNull();
    await expect(prep.getByText(/Credit needs a project/)).toBeVisible();
    await expect(canvas.getByText(/^Talk to/)).toHaveTextContent("Talk to Fay Reed. They need class credit");
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Pick a team first.");
    await pick(canvas, "Put on a team Cy Patel", "Late Trains, 0 of 5");
    await userEvent.click(canvas.getByRole("button", { name: "Add Cy Patel" }));
    await expect(await canvas.findByText("Cy Patel is on Late Trains, and can see it now.")).toBeVisible();
    await expect(calls()).toEqual([{ url: "/api/admin/teams/members", body: { teamId: "trains", userId: "cy", member: true } }]);
  },
};

/** The team of whoever does interview prep instead: added with one press, and then it's one to pick. */
export const ATeamWithoutAProject: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/it's called Unassigned until you give it a name/)).toBeVisible();
    api.spy.mockImplementationOnce(async () => jsonResponse({ error: "forbidden", message: "You aren't staff now." }, 403));
    await userEvent.click(canvas.getByRole("button", { name: "Add a team without a project" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("You aren't staff now.");
    await userEvent.click(canvas.getByRole("button", { name: "Add a team without a project" }));
    await waitFor(() => expect(canvas.queryByRole("alert")).toBeNull());
    await expect(calls().at(-1)).toEqual({ url: "/api/admin/teams", body: { cohortId: "c12", term: "SPRING", track: "WEB_DEV", id: null, name: "", sectionId: picks.section.id, noProject: true, project: "", projectUrl: "" } });
  },
};

export const WithATeamWithoutAProject: StoryObj = {
  render: () => <PicksView page={{ ...picks, teams: [...picks.teams, { id: "un", name: "Unassigned", members: 3, noProject: true }], unassigned: { name: "Unassigned", members: 3 } }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Fellows without a project go on Unassigned (3 on it).")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Add a team without a project" })).toBeNull();
  },
};

export const NotPutOnATeam: StoryObj = {
  render: () => <PicksView page={picks} />,
  beforeEach: api.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "Only a fellow of this cohort who's in the team's track that semester can be on it.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message }, 409));
    await pick(canvas, "Put on a team Eli Stone", "Night Owls, 1 of 5");
    await userEvent.click(canvas.getByRole("button", { name: "Add Eli Stone" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(message);
  },
};
