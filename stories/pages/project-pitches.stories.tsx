import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { page as browser } from "vitest/browser";
import { expect, fireEvent, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { createFetchStub, jsonResponse } from "../../.storybook/mocks/fetch-stub";
import { ProjectsView } from "../../app/teaching/projects/projects-view";
import { PicksView } from "../../app/teaching/projects/picks/[id]/picks-view";
import { routerMock } from "../../.storybook/mocks/next-navigation";
import { AboutStep } from "../../components/pitches/about-step";
import { PitchStep } from "../../components/pitches/pitch-step";
import { RankStep } from "../../components/pitches/rank-step";
import { ReadStep } from "../../components/pitches/read-step";
import { PREP, type ListChange, type PersonsPicks, type PicksPage, type PitchPage, type ProjectsPage } from "../../lib/pitches/rules";
import { stepHref, type Flow } from "../../lib/pitches/steps";

const PITCHES = "2027-02-01T22:00:00.000Z";
const VOTES = "2027-02-03T22:00:00.000Z";
const SAVED = "2027-01-30T18:00:00.000Z";
const lunch = { id: "lunch", title: "Leftover lunch", by: "Ana Lima", problem: "My office throws food away after every meeting.", audience: "Anyone who works in a big building", canDo: ["Post what's left, with a photo", "See what's near them", "Say that it's gone"], solo: false, lookingFor: "Someone who likes design" };
const laundry = { id: "laundry", title: "Laundry line", by: "Bo Chen", problem: "Nobody knows when a machine is free.", audience: "Neighbors who share a laundry room", canDo: ["See which machines are free", "Get a message when theirs is done", "Report a broken one"], solo: true, lookingFor: "" };
const lines = [{ id: "platform", title: "Platform team", about: "Build a part of this platform." }, { id: "garden", title: "Garden map", about: "" }];
const page: PitchPage = { pitches: { until: PITCHES, open: true }, votes: { until: VOTES, open: true }, own: null, vote: null, others: [{ ...lunch, changed: false }, { ...laundry, changed: false }], lines, prepAbout: PREP.about, start: null };
const vote: NonNullable<PitchPage["vote"]> = { picks: ["pitch:lunch", "choice:garden", "choice:platform", "prep"], reason: "I see this at my job every week.", teammates: "", work: ["BACK_END"], credit: "YES", updatedAt: SAVED };
const { by: _by, ...ownWords } = laundry;
const own: NonNullable<PitchPage["own"]> = { ...ownWords, credit: "NO", updatedAt: SAVED };
const LUNCH = "Leftover lunch, by Ana Lima";
const LAUNDRY = "Laundry line, by Bo Chen";

const api = createFetchStub(() => jsonResponse({}));
const calls = () => (api.spy.mock.calls as unknown as [string, RequestInit][]).map(([url, init]) => ({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> }));
/** What a story typed and didn't save is kept in the browser, so each one starts and ends without it. */
const forgetTyped = () => {
  for (const key of Object.keys(localStorage)) if (key.startsWith("ctp-pitch:")) localStorage.removeItem(key);
};

/** What the server has, for the steps after a save. */
let now: PitchPage = page;
/** Answers like the server does: with the page as it is now. */
const saving = (first: PitchPage) => () => {
  forgetTyped();
  now = first;
  const stop = api.install();
  api.spy.mockImplementation(async (url, init) => {
    const body = JSON.parse(String(init?.body)) as { pitch?: object | null; vote?: object };
    if (String(url).endsWith("/pitch")) now = { ...now, own: body.pitch ? ({ ...body.pitch, id: "mine", updatedAt: SAVED } as PitchPage["own"]) : null };
    else now = { ...now, vote: { teammates: "", ...body.vote, updatedAt: SAVED } as PitchPage["vote"] };
    return jsonResponse({ page: now });
  });
  return () => {
    stop();
    forgetTyped();
  };
};

const flow: Flow = { week: 1, slug: "project-pitches", inSection: "" };
const about = { flow, title: "Pitch and rank projects", itemId: "projects", userId: "maya", first: page, dates: { both: "Pitches close Monday at 5:00 PM. Rankings close Wednesday at 5:00 PM.", votes: "Rankings close Wednesday at 5:00 PM." }, weekHref: "/homework?week=1#week-1" };
const START = stepHref(flow, "pitch");

const meta = { title: "Pages/Project pitches", component: PitchStep, args: { ...about, excuse: null }, parameters: { pathname: START }, beforeEach: saving(page) } satisfies Meta<typeof PitchStep>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Picks from one of the selects. Its list opens over the page. */
async function pick(canvas: ReturnType<typeof within>, label: string | RegExp, option: string) {
  await userEvent.click(canvas.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
}

/** Puts choices at the end of the ranking, or in its empty place. */
async function rank(canvas: ReturnType<typeof within>, ...names: string[]) {
  for (const name of names) await userEvent.click(canvas.getByRole("button", { name: `Add ${name}` }));
}
const ranking = (canvas: ReturnType<typeof within>) => within(canvas.getByRole("group", { name: "Your ranking" })).getByRole("list");
/** What's in it, by the button that every place has. */
const inOrder = (canvas: ReturnType<typeof within>) => within(ranking(canvas)).getAllByRole("button", { name: /^Take out / }).map((button) => button.getAttribute("aria-label")!.replace("Take out ", ""));
const line = (canvas: ReturnType<typeof within>) => within(canvas.getByRole("navigation", { name: about.title }));
const keep = (part: "pitch" | "vote", from: string | null, boxes: object) => localStorage.setItem(`ctp-pitch:maya:projects:${part}`, JSON.stringify({ at: new Date().toISOString(), from, until: null, boxes }));
const kept = (part: "pitch" | "vote") => localStorage.getItem(`ctp-pitch:maya:projects:${part}`);
/** With something this browser still has from before. */
const having = (first: PitchPage, ...rest: Parameters<typeof keep>) => () => {
  const stop = saving(first)();
  keep(...rest);
  return stop;
};
const FOUR = ["pitch:lunch", "choice:platform", "prep", "choice:garden"];
/** They ranked four, and haven't said anything about themselves. */
const ranked = { picks: FOUR, reason: "", work: [], credit: null };
/** Everything is filled in, and nothing is turned in. */
const filled = { picks: FOUR, reason: "It happens at my job.", work: ["FRONT_END"], credit: "NO" };
const closed = { pitches: { until: PITCHES, open: false }, votes: { until: VOTES, open: false } };

/** Goes from step to step like the platform does: each one opens with what the server has by then. */
function Steps({ from = "read" }: { from?: string }) {
  const [at, setAt] = useState(stepHref(flow, "pitch") + (from ? `/${from}` : ""));
  useEffect(() => {
    routerMock.push.mockImplementation((href: string) => setAt(href));
    const follow = (event: MouseEvent) => {
      const href = (event.target as Element).closest("a")?.getAttribute("href");
      if (!href?.startsWith(START)) return;
      event.preventDefault();
      setAt(href);
    };
    document.addEventListener("click", follow);
    return () => {
      document.removeEventListener("click", follow);
      routerMock.push.mockReset();
    };
  }, []);
  const { pathname, searchParams } = new URL(at, "https://ctp.example");
  const props = { ...about, first: now, excused: false };
  if (pathname.endsWith("/read")) return <ReadStep {...props} show={searchParams.get("show") ?? undefined} />;
  if (pathname.endsWith("/rank")) return <RankStep {...props} />;
  return pathname.endsWith("/about-you") ? <AboutStep {...props} /> : <PitchStep {...about} first={now} excuse={null} />;
}

/** Someone who hasn't done anything yet, from the first pitch they read to a ranking that's turned in. Until then nothing goes to the platform. */
export const AllTheSteps: StoryObj = {
  render: () => <Steps />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Read what you can rank.");
    await expect(line(canvas).getByRole("link", { current: "step" })).toHaveAccessibleName("Read");
    await expect(line(canvas).getByRole("link", { name: "Rank (coming up)" })).toHaveAttribute("href", `${START}/rank`);
    // Nobody can answer the questions before they ranked, so that step isn't a link yet. And their team is nowhere here.
    await expect(line(canvas).queryByRole("link", { name: /About you|Your team/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Add to my ranking" }));
    await expect(canvas.getByText(`${LUNCH} is your first choice now.`)).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByRole("link", { name: "Change the order" })).toHaveFocus());

    await userEvent.click(line(canvas).getByRole("link", { name: /^Rank/ }));
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Rank at least four choices.");
    await expect(inOrder(canvas)).toEqual([LUNCH]);
    await expect(canvas.getByText(/^You filled this in on .* It isn't turned in yet\.$/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(canvas.getByRole("group", { name: "Your ranking" })).toHaveAccessibleDescription(/Rank at least 4 choices\.$/);
    await waitFor(() => expect(canvas.getByRole("group", { name: "Your ranking" })).toHaveFocus());
    await rank(canvas, "Platform team", PREP.title);
    // What's ranked can't be added again.
    await expect(canvas.queryByRole("button", { name: `Add ${LUNCH}` })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Add one more from the list" })).toBeVisible();
    await expect(line(canvas).queryByRole("link", { name: /About you/ })).toBeNull();
    await rank(canvas, "Garden map");
    await expect(line(canvas).getByRole("link", { name: "About you (coming up)" })).toBeVisible();
    await expect(canvas.queryByText("Rank at least 4 choices.")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));

    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Three short questions about you.");
    await expect(line(canvas).getByRole("link", { name: "Rank (done)" })).toBeVisible();
    await expect(canvas.queryByRole("textbox", { name: /on your team/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await waitFor(() => expect(why).toHaveFocus());
    await expect(why).toHaveAccessibleDescription(/Say why, in a sentence\.$/);
    await expect(canvas.getByRole("group", { name: "What you want to work on" })).toHaveAccessibleDescription(/Pick at least one\. Pick at least one\.$/);
    await expect(canvas.getByRole("group", { name: "Do you need a project for class credit?" })).toHaveAccessibleDescription("Pick one.");
    await userEvent.type(why, "It happens at my job.");
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await waitFor(() => expect(canvas.getByRole("checkbox", { name: "Front end" })).toHaveFocus());
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("radio", { name: "Not sure yet" }));
    await expect(calls()).toEqual([]);

    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByText("Your ranking is saved.")).toBeVisible();
    await expect(canvas.getByText("Your ranking is turned in. You can change it until Wednesday, February 3 at 5:00 PM.", { exact: false })).toBeVisible();
    await expect(calls()).toEqual([{ url: "/api/homework/items/projects/vote", body: { openedBy: "maya", expected: null, vote: { picks: FOUR, reason: "It happens at my job.", work: ["FRONT_END"], credit: "NOT_SURE" } } }]);
    await waitFor(() => expect(kept("vote")).toBeNull());
    await userEvent.click(line(canvas).getByRole("link", { name: "Rank (done)" }));
    await expect(canvas.getByText("This is the ranking you turned in.")).toBeVisible();
  },
};

/** The browser refuses to keep anything. What they fill in still goes along to the next step, for as long as the tab is open. */
export const ABrowserThatKeepsNothing: StoryObj = {
  tags: ["!design-system"],
  render: () => <Steps from="rank" />,
  beforeEach: () => {
    const stop = saving(page)();
    const refuse = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    return () => {
      refuse.mockRestore();
      stop();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rank(canvas, "Garden map", "Platform team", LUNCH, PREP.title);
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "I like maps.");
    await userEvent.click(canvas.getByRole("link", { name: "Change it" }));
    await expect(inOrder(canvas)).toEqual(["Garden map", "Platform team", LUNCH, PREP.title]);
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(canvas.getByRole("textbox", { name: "Why your first choice?" })).toHaveValue("I like maps.");
    // Nothing of it stays for the next story.
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
  },
};

// --- Read ----------------------------------------------------------------------------

/** One at a time, with what they ranked so far. Each has its own address, and the last one is interview prep. */
export const Reading: StoryObj = {
  render: () => <Steps from="read?show=pitch%3Alaundry" />,
  beforeEach: having({ ...page, own: { ...own, id: "mine", title: "Repair shop" } }, "vote", null, ranked),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Laundry line", level: 2 })).toBeVisible();
    await expect(canvas.getByText("Nobody knows when a machine is free.")).toBeVisible();
    await expect(canvas.getByText("Nobody. They want to build it alone.")).toBeVisible();
    const pitches = within(canvas.getByRole("region", { name: "Pitches from your section" }));
    await expect(pitches.getAllByRole("link").map((link) => link.textContent)).toEqual(["Repair shop", "Leftover lunch", "Laundry line"]);
    await expect(pitches.getByRole("link", { current: "page" })).toHaveTextContent("Laundry line");
    await expect(pitches.getByText("Your first choice")).toBeVisible();
    await expect(within(canvas.getByRole("region", { name: "Other choices" })).getByText("Your fourth choice")).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: "Next: Platform team" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "Platform team", level: 2 })).toHaveFocus());
    await expect(canvas.getByText("Build a part of this platform.")).toBeVisible();
    await expect(canvas.getByText(/^It's your second choice\./)).toBeVisible();
    await userEvent.click(canvas.getByRole("link", { name: PREP.title }));
    await expect(canvas.getByRole("heading", { name: PREP.title, level: 2 })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /^Next: / })).toBeNull();
  },
};

/** A pitch they ranked changed, and an address goes to one that isn't on the list anymore. */
export const ReadingWhatChanged: StoryObj = {
  render: () => <ReadStep {...about} excused={false} show="pitch:withdrawn" first={{ ...page, vote, others: [{ ...lunch, changed: true }, { ...laundry, changed: false }] }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^That one isn't on the list anymore\./)).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Leftover lunch", level: 2 })).toBeVisible();
    await expect(canvas.getByText("Changed since you ranked it")).toBeVisible();
    await expect(canvas.getByText("Pitched by Ana Lima. Changed since you ranked it")).toBeVisible();
    await expect(canvas.getByText("Pitched by Bo Chen. They want to build it alone")).toBeVisible();
  },
};

/** Before anyone pitched, and before the instructor filled the list. */
export const NothingYet: StoryObj = {
  render: () => <ReadStep {...about} excused={false} first={{ ...page, others: [], lines: [], pitches: { until: null, open: true }, votes: { until: null, open: true } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Nobody pitched yet.")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: PREP.title, level: 2 })).toBeVisible();
    await expect(canvas.getByText(/More pitches can come in until pitches close\./)).toBeVisible();
  },
};

/** Staff read the same. They have nothing to rank, so there's no step for it. */
export const ForATa: StoryObj = {
  render: () => <ReadStep {...about} excused={false} looking />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(line(canvas).getAllByRole("link").map((link) => link.textContent)).toEqual(["Pitch (done)", "Read"]);
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
export const FirstStepForATa: Story = {
  args: { looking: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "Your pitch" })).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.getByRole("link", { name: "What fellows can rank" })).toHaveAttribute("href", `${START}/read`);
  },
};

// --- Rank ----------------------------------------------------------------------------

/** The buttons work by keyboard, and say where a choice is now. The one they pressed keeps the focus for as long as it's there. */
export const ChangingTheOrder: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, vote }} />,
  beforeEach: saving({ ...page, vote }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("This is the ranking you turned in.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: `Move up ${LUNCH}` })).toBeNull();
    canvas.getByRole("button", { name: "Move up Platform team" }).focus();
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByText("Platform team is your second choice now.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move up Platform team" })).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    // At the top there's no way up, so it's on the other button of the same choice.
    await waitFor(() => expect(canvas.getByRole("button", { name: "Move down Platform team" })).toHaveFocus());
    await expect(inOrder(canvas)).toEqual(["Platform team", LUNCH, "Garden map", PREP.title]);
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByText("Platform team is your second choice now.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Move up Platform team" }));
    await userEvent.click(canvas.getByRole("button", { name: "Take out Garden map" }));
    await expect(await canvas.findByText("Garden map isn't in your ranking anymore.")).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: `Take out ${PREP.title}` })).toHaveFocus());
    await rank(canvas, LAUNDRY);
    await waitFor(() => expect(canvas.getByRole("button", { name: "Add Garden map" })).toHaveFocus());
    await expect(canvas.getByText("This isn't saved yet. You do that on the next step.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(routerMock.push).toHaveBeenCalledWith(`${START}/about-you`);
    // It's only in this browser, and the page never asked the platform to save it.
    await expect(JSON.parse(kept("vote")!)).toMatchObject({ from: SAVED, boxes: { picks: ["choice:platform", "pitch:lunch", "prep", "pitch:laundry"], reason: vote.reason } });
    await expect(calls()).toEqual([]);
  },
};

/** Going to another step keeps what they filled in, so nobody asks. Leaving for another page asks first. */
export const LeavingTheSteps: StoryObj = {
  tags: ["!design-system"],
  render: () => <RankStep {...about} excused={false} />,
  beforeEach: () => {
    const stop = saving(page)();
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    const stay = (event: Event) => event.preventDefault();
    document.addEventListener("click", stay);
    return () => {
      document.removeEventListener("click", stay);
      ask.mockRestore();
      stop();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("link", { name: "Back to Week 1" }));
    await expect(window.confirm).not.toHaveBeenCalled();
    await rank(canvas, "Garden map");
    await userEvent.click(line(canvas).getByRole("link", { name: /^Read/ }));
    await expect(window.confirm).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("link", { name: "Back to Week 1" }));
    await expect(window.confirm).toHaveBeenCalledWith("Your ranking isn't turned in yet. Leave anyway?");
  },
};

/** Their second choice is gone. Its place is empty, and they can fill it or take it out. */
export const PickIsGone: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, vote: { ...vote, picks: ["pitch:lunch", null, "choice:garden", "prep"] }, others: [{ ...lunch, changed: true }] }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(within(ranking(canvas)).getByText("Changed since you ranked it")).toBeVisible();
    await expect(canvas.getByText(/^Something you ranked isn't on the list anymore\. Put another/)).toBeVisible();
    await expect(within(ranking(canvas)).getAllByRole("listitem")[1]).toHaveTextContent(/Not on the list anymore\. Add another choice/);
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(canvas.getByRole("group", { name: "Your ranking" })).toHaveAccessibleDescription(/Take it out, or put something else there\.$/);
    await userEvent.click(canvas.getByRole("button", { name: "Take out your second choice, which is empty" }));
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(canvas.getByRole("group", { name: "Your ranking" })).toHaveAccessibleDescription(/Rank all 4 choices\.$/);
    await rank(canvas, "Platform team");
    await userEvent.click(canvas.getByRole("button", { name: "Next: about you" }));
    await expect(routerMock.push).toHaveBeenCalledTimes(1);
  },
};

const many = Array.from({ length: 11 }, (_, index) => ({ id: `line-${index}`, title: `Idea ${index + 1}`, about: "" }));
/** They ranked as many as they can, and one of those is gone. Another one still fits in its place. */
export const AFullRankingWithAnEmptyPlace: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, others: [], lines: many, vote: { ...vote, picks: [...many.slice(0, 4).map(({ id }) => `choice:${id}` as const), null, ...many.slice(4, 9).map(({ id }) => `choice:${id}` as const)] } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rank(canvas, "Idea 11");
    await expect(inOrder(canvas)[4]).toBe("Idea 11");
    await expect(inOrder(canvas)).toHaveLength(10);
    await expect(canvas.getByText(/^You ranked 10, and that's the most\./)).toBeVisible();
  },
};

/** The list was short when they ranked it, and it's longer now. */
export const TheListIsLonger: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, vote: { ...vote, picks: ["choice:garden", "prep"] } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^The list is longer now\. Rank at least 4, and save it on the next step\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Add 2 more from the list" })).toBeVisible();
  },
};

const LONG = "A map of every community garden with room for volunteers, and what grows there";
const NO_SPACES = "NeighborhoodgardenvolunteeringcalendarandmapforeveryoneinthewholecityofNewYorkok";
/** The longest titles on a phone. They wrap, and nothing goes past the screen. */
export const LongTitlesOnAPhone: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, lines: [{ id: "garden", title: LONG, about: "" }, { id: "word", title: NO_SPACES, about: "" }], vote: { ...vote, picks: ["choice:garden", "choice:word", "pitch:lunch"] } }} />,
  beforeEach: saving(page),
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
      for (const item of canvas.getAllByRole("listitem").filter((one) => !one.closest("nav"))) {
        await expect(fits(item)).toBe(true);
        for (const button of within(item).getAllByRole("button")) await expect(onScreen(button)).toBe(true);
      }
      await expect(within(ranking(canvas)).getAllByRole("listitem")[0]!.offsetHeight).toBeGreaterThan(50);
    } finally {
      await browser.viewport(innerWidth, innerHeight);
    }
  },
};

/** They withdrew the pitch that was their first choice. The next one they add goes there. */
export const RankingAfterWithdrawing: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, vote: { ...vote, picks: [null, "pitch:lunch", "choice:garden", "prep"] } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rank(canvas, "Platform team");
    await expect(inOrder(canvas)).toEqual(["Platform team", LUNCH, "Garden map", PREP.title]);
  },
};

export const RankingsAreClosed: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, ...closed, vote }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Your ranking is turned in. Rankings are closed, so nothing can change anymore.")).toBeVisible();
    await expect(canvas.getAllByRole("listitem").map((item) => item.textContent)).toEqual(expect.arrayContaining([`1${LUNCH}`, "2Garden map"]));
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** They'd use their own pitch for class credit. An address of this step they kept still says how it stands. */
export const NothingToRank: StoryObj = {
  render: () => <RankStep {...about} excused={false} first={{ ...page, own: { ...own, credit: "YES" } }} />,
  beforeEach: having(page, "vote", null, ranked),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("There's nothing to rank.");
    await expect(canvas.getByText(/^Your pitch is turned in\. .*it's your project/)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
    // What they filled in before stays where it is, in case they change that answer.
    await expect(kept("vote")).not.toBeNull();
  },
};

// --- About you -------------------------------------------------------------------------

/** They have the address, and didn't rank anything yet. What they wrote here before isn't lost. */
export const TheQuestionsTooEarly: StoryObj = {
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: having(page, "vote", null, { ...ranked, picks: ["prep"], reason: "I have interviews in March." }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Rank your choices first.")).toBeVisible();
    await expect(canvas.getByText("Rank at least 4 choices.")).toBeVisible();
    await expect(canvas.getByText(/^What you wrote on this page is still here\./)).toBeVisible();
    await expect(canvas.queryByRole("form")).toBeNull();
    await expect(kept("vote")).toContain("I have interviews in March.");
  },
};

/** Interview prep first: nobody asks what to work on, and class credit gets a note. */
export const InterviewPrepFirst: StoryObj = {
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: having(page, "vote", null, { ...ranked, picks: ["prep", "choice:platform", "choice:garden", "pitch:lunch"], work: ["AI"] }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Two short questions about you.");
    await expect(canvas.queryByRole("group", { name: "What you want to work on" })).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", { name: "Why your first choice?" }), "Interviews in March.");
    await userEvent.click(canvas.getByRole("radio", { name: "Yes" }));
    await expect(canvas.getByText(/Class credit needs a project/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByText("Your ranking is saved.")).toBeVisible();
    await expect(calls()[0]!.body.vote).toEqual({ picks: ["prep", "choice:platform", "choice:garden", "pitch:lunch"], reason: "Interviews in March.", work: [], credit: "YES" });
  },
};

/** No answer comes, like on bad wifi. After 15 seconds the form can be used again, with everything still in it. */
export const NoAnswer: StoryObj = {
  tags: ["!design-system"],
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: () => {
    const stop = having(page, "vote", null, ranked)();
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
    await userEvent.type(why, "It happens at my job.");
    await userEvent.click(canvas.getByRole("checkbox", { name: "Front end" }));
    await userEvent.click(canvas.getByRole("radio", { name: "No" }));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("this may not be saved. What you wrote is still here.");
    await expect(AbortSignal.timeout).toHaveBeenCalledWith(15_000);
    await expect(why).toHaveValue("It happens at my job.");
    await expect(why).not.toHaveAttribute("readonly");
    await expect(canvas.getByRole("button", { name: "Turn in my ranking" })).toBeEnabled();
    await expect(kept("vote")).toContain("It happens at my job.");
  },
};

/** They typed something, and then saved another version somewhere else. What's saved stays in the boxes until they ask. */
export const TypedBeforeANewerSave: StoryObj = {
  render: () => <AboutStep {...about} excused={false} first={{ ...page, vote }} />,
  // From when the form still asked who they'd like on their team.
  beforeEach: having({ ...page, vote }, "vote", null, { picks: vote.picks, reason: "An older reason.", teammates: "Ana", work: vote.work, credit: vote.credit }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await expect(await canvas.findByText(/^This browser still has something you typed on/)).toBeVisible();
    await expect(why).toHaveValue(vote.reason);
    await userEvent.click(canvas.getByRole("button", { name: "Look at what I typed" }));
    await expect(why).toHaveValue("An older reason.");
    await expect(canvas.getByText(/^You changed your ranking on .* It isn't saved yet\.$/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save my changes" }));
    await expect(await canvas.findByText("Your ranking is saved.")).toBeVisible();
    await expect(calls()[0]!.body.vote).not.toHaveProperty("teammates");
    await waitFor(() => expect(kept("vote")).toBeNull());
    await expect(canvas.queryByText(/It isn't saved yet/)).toBeNull();
  },
};

/** Another tab saved a newer ranking. What they have here stays, so they can copy it. */
export const TwoTabs: StoryObj = {
  render: () => <AboutStep {...about} excused={false} first={{ ...page, vote }} />,
  beforeEach: saving({ ...page, vote }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message, page: { ...page, vote: { ...vote, reason: "From the other tab", updatedAt: VOTES } } }, 409));
    const why = canvas.getByRole("textbox", { name: "Why your first choice?" });
    await expect(canvas.getByRole("button", { name: "Save my changes" })).toBeDisabled();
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

/** Something they ranked was taken off the list while they answered. They're sent back to rank, and keep their answers. */
export const GoneWhileAnswering: StoryObj = {
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: having(page, "vote", null, filled),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "Something you ranked isn't on the list anymore. Take it out, or put something else there.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "validation", message, field: "picks", page: { ...page, lines: [...page.lines.slice(1), { id: "new", title: "Bike shop", about: "" }] } }, 422));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(message);
    await waitFor(() => expect(canvas.getByRole("heading", { level: 1 })).toHaveFocus());
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Rank your choices first.");
    await expect(kept("vote")).toContain("It happens at my job.");
  },
};

/** The first answer got lost, so they don't know that their pitch for class credit arrived. By the next try pitches are closed, and the page says that it's in. */
export const ItWasSavedAfterAll: StoryObj = {
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: having(page, "vote", null, filled),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Rankings are closed in your section now, so this wasn't saved.", page: { ...page, own: { ...own, credit: "YES" }, ...closed } }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByText(/^Your pitch is turned in\. .*it's your project/)).toBeVisible();
    await expect(canvas.queryByText(/didn't rank any/)).toBeNull();
  },
};

/** Rankings closed while the page was open. What they typed can still be copied. */
export const ClosingWhileOpen: StoryObj = {
  render: () => <AboutStep {...about} excused={false} />,
  beforeEach: having(page, "vote", null, filled),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Rankings are closed in your section now, so this wasn't saved.", page: { ...page, ...closed } }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Turn in my ranking" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Rankings are closed");
    await expect(canvas.getByRole("textbox", { name: "Why your first choice?" })).toHaveValue("It happens at my job.");
    await expect(canvas.getByRole("textbox", { name: "Why your first choice?" })).toHaveAttribute("readonly");
    await expect(canvas.queryByRole("button", { name: "Turn in my ranking" })).toBeNull();
  },
};

/** The first ranking starts with what they said on their pitch. Someone who ranked before we stopped asking for teammates still sees what they wrote. */
export const FromBefore: StoryObj = {
  render: () => <AboutStep {...about} excused={false} first={{ ...page, own: { ...own, credit: "NOT_SURE" }, vote: { ...vote, teammates: "Ana, from my other class" } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("group", { name: "Who you'd like on your team" })).toHaveTextContent("Ana, from my other class");
    await expect(canvas.queryByRole("textbox", { name: /on your team/ })).toBeNull();
    await expect(canvas.getByRole("radio", { name: "Yes" })).toBeChecked();
  },
};
export const StartsWithTheAnswerOnTheirPitch: StoryObj = {
  render: () => <AboutStep {...about} excused={false} first={{ ...page, own: { ...own, credit: "NOT_SURE" } }} />,
  beforeEach: having(page, "vote", null, ranked),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("radio", { name: "Not sure yet" })).toBeChecked();
  },
};

export const AnswersAfterRankingsClose: StoryObj = {
  render: () => <AboutStep {...about} excused={false} first={{ ...page, ...closed, vote: { ...vote, teammates: "Ana" } }} />,
  beforeEach: saving(page),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(vote.reason)).toBeVisible();
    await expect(canvas.getByText("Back end")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).toBeNull();
    await expect(canvas.getByRole("group", { name: "Who you'd like on your team" })).toHaveTextContent("Ana");
  },
};

// --- Pitch -----------------------------------------------------------------------------

/** The page of the homework: how it stands, and what's next. */
export const FirstStep: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Pitch and rank projects");
    await expect(canvas.getByText(/^Nothing is turned in yet\. You can pitch until/)).toBeVisible();
    await expect(canvas.getByText(/^Pitches close Monday at 5:00 PM\. Rankings close Wednesday at 5:00 PM\. A first choice isn't promised/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Read the pitches" })).toHaveAttribute("href", `${START}/read`);
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
  },
};
export const FirstStepOnceItsTurnedIn: Story = {
  args: { first: { ...page, vote } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: "Your ranking" })).toHaveAttribute("href", `${START}/rank`);
    await expect(line(canvas).getByRole("link", { name: "About you (done)" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
  },
};
/** An old link to the ranking on this page goes on to the step that has it now. */
export const OldLink: Story = {
  tags: ["!design-system"],
  beforeEach: () => {
    const stop = saving(page)();
    window.location.hash = "#vote";
    return () => {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      stop();
    };
  },
  play: async () => {
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith(`${START}/rank`));
  },
};

/** A new pitch starts with what they wrote before. After it they rank their choices, and their own can be one. */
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
    const credit = form.getByRole("radiogroup", { name: "Would you use this project for class credit?" });
    await expect(credit).toHaveAccessibleDescription("Pick one.");
    await expect(form.getByText(/Your section and your TA don't\.$/)).toBeVisible();
    await userEvent.click(within(credit).getByRole("radio", { name: "Not sure yet" }));
    await expect(form.getByText("Then rank your choices too. Your own pitch can be one of them.")).toBeVisible();
    await userEvent.click(form.getByRole("button", { name: "Turn in my pitch" }));
    await expect(await canvas.findByText("Your pitch is saved. Now rank your choices.")).toBeVisible();
    await expect(form.getByRole("button", { name: "Save my changes" })).toBeDisabled();
    await expect(calls()[0]!.body).toMatchObject({ expected: null, pitch: { title: "Repair shop", credit: "NOT_SURE", solo: true, lookingFor: "", canDo: ["Add a job", "Look one up", "Say it's done"] } });
  },
};

const forCredit = { ...page, own: { ...own, credit: "YES" as const }, others: page.others.slice(0, 1) };
/** They'd use it for class credit, so it's their project and there's nothing to rank. Changing the answer brings the ranking back. */
export const PitchedForClassCredit: Story = {
  args: { first: forCredit },
  beforeEach: saving(forCredit),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Your pitch is turned in\. .*it's your project, alone or with a team/)).toBeVisible();
    await expect(line(canvas).queryByText(/Rank/)).toBeNull();
    await expect(canvas.queryByText(/A first choice isn't promised/)).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Ask to be excused" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Change my pitch" }));
    const form = within(canvas.getByRole("form", { name: "Your pitch" }));
    await expect(form.getByText("Then this is your project, alone or with a team, and you don't rank anything.")).toBeVisible();
    await userEvent.click(form.getByRole("radio", { name: "No" }));
    await userEvent.click(form.getByRole("button", { name: "Save my changes" }));
    await expect(await canvas.findByText("Your pitch is saved. Now rank your choices.")).toBeVisible();
    await expect(canvas.getByText(/^Your pitch is on the list\. Now rank your choices/)).toBeVisible();
    await expect(line(canvas).getByRole("link", { name: "Rank (coming up)" })).toBeVisible();
  },
};

export const Withdrawing: Story = {
  args: { first: forCredit },
  beforeEach: saving(forCredit),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Withdraw your pitch?" }));
    await waitFor(() => expect(dialog.getByText(/this homework won't be turned in anymore/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. Rank your choices to turn this homework in.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("button", { name: "Ask to be excused" })).toBeVisible();
    await expect(calls()[0]!.body).toEqual({ openedBy: "maya", expected: SAVED, pitch: null });
  },
};

const rankedOwn: PitchPage = { ...page, own, others: page.others.slice(0, 1), vote: { ...vote, picks: ["pitch:laundry", "pitch:lunch", "choice:garden", "prep"] } };
/** What was theirs leaves an empty place in their ranking. */
export const WithdrawingWhatTheyRanked: Story = {
  args: { first: rankedOwn },
  beforeEach: saving(rankedOwn),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Withdraw my pitch" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Withdraw my pitch" }));
    await expect(await canvas.findByText("Your pitch is withdrawn. It leaves an empty place in your ranking, so change that and save.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByText(/^Your ranking is turned in, but something in it isn't on the list anymore\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Your ranking" })).toHaveAttribute("href", `${START}/rank`);
  },
};

const typedPitch = { title: "Bike repair", problem: "Every shop is full.", audience: "", canDo: ["", "", ""], solo: false, lookingFor: "", credit: null };
/** They typed half a pitch and closed the tab. It's back in the boxes, and still not saved. */
export const TypedBefore: Story = {
  beforeEach: having(page, "pitch", null, typedPitch),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/^We put back what you typed here on .* It isn't saved yet\.$/)).toBeVisible();
    const title = canvas.getByRole("textbox", { name: "Title" });
    await expect(title).toHaveValue("Bike repair");
    await userEvent.type(title, " club");
    await waitFor(() => expect(kept("pitch")).toContain("Bike repair club"));
    await userEvent.click(canvas.getByRole("button", { name: "Start over" }));
    await expect(title).toHaveValue("");
    await waitFor(() => expect(kept("pitch")).toBeNull());
    await expect(calls()).toEqual([]);
  },
};

/** Another tab saved a newer pitch. What they have here stays, and saving it can't go over the new one. */
export const APitchFromAnotherTab: Story = {
  args: { first: { ...page, own } },
  beforeEach: saving({ ...page, own }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const message = "You changed this in another tab or on another device. Copy what you wrote here, and reload the page to see the newest.";
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message, page: { ...page, own: { ...own, title: "From the other tab", updatedAt: VOTES } } }, 409));
    await userEvent.click(canvas.getByRole("button", { name: "Change my pitch" }));
    const form = within(canvas.getByRole("form", { name: "Your pitch" }));
    await userEvent.type(form.getByRole("textbox", { name: "Title" }), " two");
    for (const time of [1, 2]) {
      await userEvent.click(form.getByRole("button", { name: "Save my changes" }));
      await waitFor(() => expect(calls()).toHaveLength(time));
      await expect(await form.findByRole("alert")).toHaveTextContent(message);
    }
    await expect(form.getByRole("textbox", { name: "Title" })).toHaveValue("Laundry line two");
    await expect(calls().map(({ body }) => body.expected)).toEqual([SAVED, SAVED]);
  },
};

export const OnlyVotesOpen: Story = {
  args: { first: { ...page, pitches: { until: PITCHES, open: false }, own } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("form", { name: "Your pitch" })).toBeNull();
    await expect(canvas.getByRole("heading", { name: "Laundry line", level: 3 })).toBeVisible();
    await expect(canvas.getByText(/^Your pitch is on the list\. Now rank your choices/)).toBeVisible();
  },
};

export const ClosedWithNothing: Story = {
  args: { first: { ...page, ...closed } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Rankings are closed, and you didn't rank any projects. Talk to your TA or instructor.")).toBeVisible();
    await expect(line(canvas).queryByText(/Rank/)).toBeNull();
  },
};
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
    await expect(within(canvasElement).getByText(/You can still turn this in until rankings close/)).toBeVisible();
  },
};

// --- The instructor's list ---------------------------------------------------------

const sections = [{ slug: "friday", name: "Friday 3:00 PM" }, { slug: "tuesday", name: "Tuesday 6:00 PM" }];
const projects: ProjectsPage = {
  section: { id: "friday", name: "Friday 3:00 PM", slug: "friday" },
  mayChange: true,
  picksHref: "/teaching/projects/picks/friday",
  item: { title: "Pitch and rank projects", week: 1, slug: "project-pitches", out: true },
  dates: { pitches: PITCHES, votes: VOTES, open: { pitches: true, votes: true }, set: true, clocks: { pitches: "2027-02-01T17:00", votes: "2027-02-03T17:00" } },
  lines: [
    { ...lines[0]!, hidden: false, updatedAt: SAVED, pickedBy: [{ name: "Cy Patel", rank: 1, away: false }, { name: "Dee Moss", rank: 2, away: true }] },
    { ...lines[1]!, hidden: true, updatedAt: SAVED, pickedBy: [] },
  ],
  prep: { about: PREP.about, saved: null, pickedBy: [{ name: "Fay Reed", rank: 1, away: false }] },
  pitches: [{ ...lunch, credit: "YES" }, { ...laundry, credit: "NOT_SURE" }],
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
    await expect(canvas.getByText("For class credit: Yes")).toBeVisible();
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
    await waitFor(() => expect(dialog.getByText("Cy Patel ranked it. They have to change their ranking, and the platform doesn't tell them.")).toBeVisible());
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
    await expect(canvas.getByText("Rankings closed Wednesday, February 3 at 5:00 PM. The homework was due then.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Hide Platform team" }));
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(dialog.getByText(/Rankings are closed, so they can't change their ranking/)).toBeVisible());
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
    api.spy.mockImplementation(async () => jsonResponse({ error: "validation", message: "Rankings can't close before pitches do.", page: projects }, 422));
    await userEvent.click(canvas.getByRole("button", { name: "Change the dates" }));
    await expect(canvas.getByLabelText("Pitches close")).toHaveValue("2027-02-01T17:00");
    await userEvent.click(canvas.getByRole("button", { name: "Save the dates" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Rankings can't close before pitches do.");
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
    await expect(canvas.queryByText(/so rankings close/)).toBeNull();
    fireEvent.change(canvas.getByLabelText("Rankings close"), { target: { value: "2026-01-06T17:00" } });
    await expect(canvas.getByText("That's in the past, so rankings close as soon as you save. Whoever turned it in after that time shows as late.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save the dates" }));
    await expect(await canvas.findByText("Rankings closed Tuesday, January 6 at 5:00 PM. The homework was due then.")).toBeVisible();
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
    fireEvent.change(canvas.getByLabelText("Rankings close"), { target: { value: "2027-02-05T17:00" } });
    await userEvent.click(canvas.getByRole("button", { name: "Edit Platform team" }));
    await userEvent.click(canvas.getByRole("button", { name: "Show Garden map" }));
    await expect(await canvas.findByText("Garden map is on the list again.")).toBeVisible();
    await expect(canvas.getByLabelText("Rankings close")).toHaveValue("2027-02-05T17:00");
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
  render: () => <ProjectsView sections={sections.slice(0, 1)} first={{ ...projects, mayChange: false, picksHref: null, lines: projects.lines.map((line) => ({ ...line, pickedBy: null })), prep: { ...projects.prep, pickedBy: null }, pitches: [lunch, laundry] }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("link", { name: "What everyone picked" })).toBeNull();
    await expect(canvas.queryByText(/Cy Patel|Fay Reed|class credit/)).toBeNull();
  },
};

// --- What everyone picked ------------------------------------------------------------

const lunchPick = { key: "pitch:lunch", title: lunch.title, by: lunch.by, off: null } as const;
const platformPick = { key: "choice:platform", title: "Platform team", by: null, off: null } as const;
const prepPick = { key: "prep", title: PREP.title, by: null, off: null } as const;
const gonePick = { key: "pitch:gone", title: "A pitch that was withdrawn", by: "Dee Moss", off: "withdrawn" } as const;
const someone = (name: string, more: Partial<PersonsPicks> = {}): PersonsPicks => ({ userId: name.split(" ")[0]!.toLowerCase(), name, picks: [], pitched: false, pitchCredit: null, theirs: false, creditNeedsProject: false, vote: null, teams: [], ...more });
const picks: PicksPage = {
  asOf: "2027-02-04T15:00:00.000Z",
  section: projects.section,
  item: { title: "Pitch and rank projects" },
  votesUntil: VOTES,
  votesOpen: false,
  people: [
    someone("Cy Patel", { picks: [lunchPick, gonePick, platformPick, prepPick], vote: { reason: "I see this at my job.", teammates: "Someone who likes design", work: ["BACK_END", "AI"], credit: "YES" } }),
    someone("Ana Lima", { picks: [lunchPick], pitched: true, pitchCredit: "YES", theirs: true, teams: ["Night Owls"] }),
    someone("Eli Stone"),
    someone("Fay Reed", { picks: [prepPick, platformPick], creditNeedsProject: true, vote: { reason: "I have interviews in March.", teammates: "", work: [], credit: "YES" } }),
  ],
  totals: [{ ...lunchPick, places: [2, 0, 0, 0] }, { ...gonePick, places: [0, 1, 0, 0] }, { ...platformPick, places: [0, 1, 1, 0] }, { ...prepPick, places: [1, 0, 0, 1] }],
  options: [
    { key: "pitch:lunch", title: lunch.title, by: lunch.by, sizes: { min: 1, max: 5 }, usual: { min: 1, max: 5 }, owner: "ana", alone: null },
    { key: "choice:platform", title: "Platform team", by: null, sizes: { min: 3, max: 5 }, usual: { min: 3, max: 5 }, owner: null, alone: null },
    { key: "prep", title: PREP.title, by: null, sizes: { min: 1, max: 60 }, usual: { min: 1, max: 60 }, owner: null, alone: null },
  ],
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
    await userEvent.click(canvas.getByRole("button", { name: "Needs class credit (3)" }));
    await expect(cards()).toEqual(["Cy Patel", "Ana Lima", "Fay Reed"]);
    await userEvent.click(canvas.getByRole("button", { name: "Nothing ranked (1)" }));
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
    await expect(canvas.getByText(/^One fellow ranked nothing yet:/)).toHaveTextContent("Eli Stone.");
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

// --- Drafting teams ------------------------------------------------------------------

const ballotOf = (credit: "YES" | "NO" | "NOT_SURE") => ({ reason: "Because.", teammates: "", work: ["AI" as const], credit });
/** Ana pitched for class credit. Gia and Hal want interview prep most, and Hal isn't sure about credit. Eli ranked nothing, and Ivy has a team. */
const toDraft: PicksPage = {
  ...picks,
  people: [
    someone("Ana Lima", { picks: [lunchPick], pitched: true, pitchCredit: "YES", theirs: true }),
    ...["Bo Chen", "Cy Patel", "Dee Moss"].map((name) => someone(name, { picks: [platformPick, lunchPick, prepPick], vote: ballotOf("NO") })),
    someone("Fay Reed", { picks: [lunchPick, platformPick, prepPick], vote: ballotOf("YES") }),
    someone("Gia Park", { picks: [prepPick, platformPick, lunchPick], vote: ballotOf("NO") }),
    someone("Hal Ruiz", { picks: [prepPick, platformPick, lunchPick], vote: ballotOf("NOT_SURE") }),
    someone("Eli Stone"),
    someone("Ivy Cole", { teams: ["Night Owls"] }),
  ],
};
const group = (canvas: ReturnType<typeof within>, name: string) => within(within(canvas.getByRole("region", { name: "Draft teams" })).getByRole("group", { name }));

/** One press drafts, another one saves. Nothing is sent before that. */
export const DraftingTeams: StoryObj = {
  render: () => <PicksView page={toDraft} />,
  beforeEach: picksChange,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Not in a draft, because they ranked nothing: Eli Stone\./)).toBeVisible();
    await expect(canvas.getByText("1 person on a team already stays there.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 7 people" }));
    await waitFor(() => expect(canvas.getByRole("heading", { name: "The draft" })).toHaveFocus());
    await expect(within(canvas.getByRole("list", { name: "Who got what" })).getByText("First choice: 7")).toBeVisible();
    const own = group(canvas, lunch.title);
    await expect(own.getByText("Ana Lima", { selector: "p" })).toBeVisible();
    await expect(own.getByText("Their own pitch, for class credit")).toBeVisible();
    await expect(own.getByText("Fay Reed", { selector: "p" })).toBeVisible();
    // Not sure isn't a yes, so it's only pointed out.
    await expect(group(canvas, PREP.title).getByText(/They aren't sure about class credit/)).toBeVisible();

    // Moving someone keeps them there in the next draft too.
    await pick(canvas, "Move Gia Park to", "Platform team");
    await expect(group(canvas, "Platform team").getByText("Gia Park", { selector: "p" })).toBeVisible();
    // The same select, in the other group now.
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Move Gia Park to" })).toHaveFocus());
    await expect(canvas.getByText("Gia Park moved to Platform team.")).toBeInTheDocument();
    await expect(canvas.getByRole("checkbox", { name: "Keep Gia Park here" })).toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Draft again" }));
    await expect(group(canvas, "Platform team").getByText("Gia Park", { selector: "p" })).toBeVisible();
    await expect(calls()).toEqual([]);

    await userEvent.click(canvas.getByRole("button", { name: "Save these teams" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Put 7 people on 3 teams?" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Save these teams" }));
    await expect(await canvas.findByText("Saved. 7 people have a team now, and can see it.")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(calls()).toEqual([
      {
        url: "/api/admin/teams/draft",
        body: {
          sectionId: "friday",
          asOf: picks.asOf,
          groups: [
            { key: "pitch:lunch", teamId: null, people: ["ana", "fay"] },
            { key: "choice:platform", teamId: null, people: ["bo", "cy", "dee", "gia"] },
            { key: "prep", teamId: null, people: ["hal"] },
          ],
        },
      },
    ]);
  },
};

const lateDraft = createFetchStub(() => jsonResponse({ error: "conflict", message: "Someone in this draft changed their pitch or their ranking meanwhile. The page shows the latest now, so draft again." }, 409));
/** A choice went off the list, and staff see who that leaves without a place. The draft is still the old one, so it isn't saved until they draft again. */
export const AChoiceThatWent: StoryObj = {
  render: function Render() {
    const [page, setPage] = useState(toDraft);
    return (
      <>
        <button type="button" onClick={() => setPage({ ...toDraft, asOf: "2027-02-04T16:00:00.000Z", options: toDraft.options.filter(({ key }) => key !== "choice:platform") })}>Load it again</button>
        <PicksView page={page} />
      </>
    );
  },
  beforeEach: lateDraft.install,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 7 people" }));
    await userEvent.click(canvas.getByRole("button", { name: "Load it again" }));
    await expect(within(canvas.getByRole("list", { name: "Who got what" })).getByText("No place: 3")).toBeVisible();
    await expect(group(canvas, "No place").getByText("Bo Chen", { selector: "p" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save these teams" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Put 4 people on 2 teams?" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Save these teams" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("so draft again");
    await expect(JSON.parse(String((lateDraft.spy.mock.calls as unknown as [string, RequestInit][])[0]![1].body))).toMatchObject({ asOf: toDraft.asOf });
  },
};

/** Signed out meanwhile. The page isn't loaded again, so what they moved is still there to save. */
export const ADraftThatIsntSaved: StoryObj = {
  render: () => <PicksView page={toDraft} />,
  beforeEach: picksChange,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 7 people" }));
    await pick(canvas, "Move Gia Park to", "Platform team");
    api.spy.mockImplementation(async () => jsonResponse({ error: "unauthorized", message: "Sign in first." }, 401));
    await userEvent.click(canvas.getByRole("button", { name: "Save these teams" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Put 7 people on 3 teams?" }));
    await userEvent.click(await dialog.findByRole("button", { name: "Save these teams" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(await canvas.findByText("Sign in first.")).toBeVisible();
    await expect(group(canvas, "Platform team").getByText("Gia Park", { selector: "p" })).toBeVisible();
  },
};

/** Too few people for the smallest size, so the choice doesn't run and the page says so. */
export const AChoiceTooSmallToRun: StoryObj = {
  render: () => <PicksView page={{ ...toDraft, people: toDraft.people.filter(({ name }) => !/Bo|Dee|Gia|Hal/.test(name)) }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 3 people" }));
    await expect(await canvas.findByText("Not running, because too few people would be on it: Platform team.")).toBeVisible();
    await expect(group(canvas, lunch.title).getByText("Their second choice")).toBeVisible();
  },
};

/** Someone who needs a project has no room on one, so the page names what's in the way. */
export const NoRoomOnAProject: StoryObj = {
  render: () => <PicksView page={{ ...toDraft, people: toDraft.people.filter(({ name }) => /Ana|Fay/.test(name)), options: toDraft.options.map((option) => (option.owner ? { ...option, sizes: { min: 1, max: 1 } } : option)) }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 2 people" }));
    await expect(await group(canvas, "No place").findByText("Fay Reed", { selector: "p" })).toBeVisible();
    await expect(canvas.getByText(/are in the way|is in the way/)).toBeVisible();
    await expect(within(canvas.getByRole("list", { name: "Who got what" })).getByText("No place: 1")).toBeVisible();
  },
};

/** Someone on it was put on a team meanwhile. The draft stays, so staff see what it was. */
export const ADraftThatIsTooOld: StoryObj = {
  render: () => <PicksView page={toDraft} />,
  beforeEach: () => {
    const stop = api.install();
    api.spy.mockImplementation(async () => jsonResponse({ error: "conflict", message: "Someone in this draft was put on a team meanwhile. The page shows the latest now, so draft again." }, 409));
    return stop;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Draft teams for 7 people" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save these teams" }));
    await userEvent.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Save these teams" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(await canvas.findByRole("alert")).toHaveTextContent("put on a team meanwhile");
    await expect(canvas.getByRole("button", { name: "Draft again" })).toBeEnabled();
  },
};

export const ChangingTheSizes: StoryObj = {
  render: () => <PicksView page={toDraft} />,
  beforeEach: picksChange,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("How many people each choice takes"));
    const smallest = canvas.getByRole("spinbutton", { name: "Smallest team for Platform team" });
    await expect(smallest).toHaveValue(3);
    await expect(canvas.getByRole("button", { name: "Save the sizes" })).toBeDisabled();
    await userEvent.clear(smallest);
    await userEvent.type(smallest, "6");
    await userEvent.click(canvas.getByRole("button", { name: "Save the sizes" }));
    await expect(smallest).toBeInvalid();
    await expect(calls()).toEqual([]);
    await userEvent.clear(smallest);
    await userEvent.type(smallest, "2");
    await userEvent.click(canvas.getByRole("button", { name: "Save the sizes" }));
    await expect(await canvas.findByText("The sizes are saved. The next draft goes by them.")).toBeVisible();
    await expect(calls()).toEqual([{ url: "/api/admin/teams/sizes", body: { sectionId: "friday", sizes: [{ key: "choice:platform", sizes: { min: 2, max: 5 } }] } }]);
  },
};
