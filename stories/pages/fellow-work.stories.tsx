import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { expect, spyOn, userEvent, waitFor, within } from "storybook/test";

import { routerMock } from "../../.storybook/mocks/next-navigation";
import { WorkView } from "@/app/homework/review/[id]/work-view";
import { NO_FEEDBACK, NO_ROUNDS } from "@/lib/badges/evidence";
import { NO_CLAIMS } from "@/lib/homework/entry";
import type { ReviewedWork } from "@/lib/homework/review";

const work: ReviewedWork = {
  own: false,
  versionId: "v",
  closedId: null,
  fellow: "Maya Okafor",
  previous: { submissionId: "a", name: "Ana Reyes" },
  next: { submissionId: "c", name: "Theo Brandt" },
  week: 1,
  title: "The longest name on the list",
  prompt: "Find the longest name on the list. With a tie, it's the first one.",
  kind: "CODE",
  appMap: null,
  progress: "turned-in",
  submittedAt: new Date("2027-02-04T20:00:00Z"),
  due: new Date("2027-02-05T20:00:00Z"),
  sectionSlug: "friday",
  current: true,
  drawn: false,
  optional: false,
  pitch: null,
  picksHref: null,
  body: "",
  claims: NO_CLAIMS,
  entries: [],
  answers: [],
  quiz: false,
  questions: null,
  code: [{ language: "typescript", code: "const longestName = (names: string[]) => names[0] ?? null;" }],
  share: { note: null, left: false },
  feedback: null,
  rounds: null,
  checks: {},
  ladder: true,
  level: null,
  hints: [],
};
const claim = { text: "I found the bug before it went out.", link: "https://example.com/pull/7" };
const entry: ReviewedWork = {
  ...work,
  title: "Self-advocacy, week 1",
  prompt: "Make a claim for each of the four, and show it.",
  kind: "ENTRY",
  code: [],
  share: null,
  claims: { agents: claim, execution: claim, ownership: claim, collaboration: claim, kudos: { noOne: true, people: [] } },
  feedback: NO_FEEDBACK,
  rounds: NO_ROUNDS,
  level: 1,
};

const meta = {
  title: "Pages/Fellow's work",
  component: WorkView,
  args: { submissionId: "b", work, solution: null, back: { href: "/homework/review?section=friday&week=1", text: "Week 1, whole section" } },
} satisfies Meta<typeof WorkView>;
export default meta;
type Story = StoryObj<typeof meta>;

const comesFirst = (first: Element, second: Element) => (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && first.getBoundingClientRect().top <= second.getBoundingClientRect().top;

/** The problem beside the work. */
export const Code: Story = {
  args: { solution: { typescript: "const longestName = () => null;", python: null, notes: "" }, keep: "?flagged=all" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/With a tie/)).toBeVisible();
    await expect(canvas.getByText("Solution")).toBeVisible();
    // Above the work and below it, each with a name of its own.
    for (const name of ["Other fellows", "Other fellows, after the work"]) {
      const nav = within(canvas.getByRole("navigation", { name }));
      await expect(nav.getByRole("link", { name: "Previous: Ana Reyes" })).toHaveAttribute("href", "/homework/review/a?flagged=all");
      await expect(nav.getByRole("link", { name: "Next: Theo Brandt" })).toHaveAttribute("href", "/homework/review/c?flagged=all");
    }
  },
};

/** The problem is one line above the work. */
export const CodeOnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fold = canvas.getByRole("button", { name: "The problem", expanded: false });
    await expect(canvas.getByText(/With a tie/)).not.toBeVisible();
    await expect(comesFirst(fold, canvas.getByRole("heading", { name: "Their work" }))).toBe(true);
    await userEvent.click(fold);
    await expect(canvas.getByText(/With a tie/)).toBeVisible();
  },
};

/** One column, with what was asked folded under it. There's no solution, so nothing about one. */
export const Entry: Story = {
  args: { work: entry },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const asked = canvas.getByText("What was asked");
    await expect(comesFirst(canvas.getByRole("heading", { name: "Their work" }), asked)).toBe(true);
    await expect(canvas.queryByText(/solution/i)).toBeNull();
    await expect(canvas.getByText(/Make a claim for each/)).not.toBeVisible();
    await userEvent.click(asked);
    await expect(canvas.getByText(/Make a claim for each/)).toBeVisible();
  },
};

/** An accept is always for the next level, so the page says which one that is. */
export const SaysWhatItCountsFor: Story = {
  args: { work: { ...entry, level: 4 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/is at FE4, so what you accept counts for FE4\. Only you, their instructors and the CTP staff see their level here\.$/)).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: "Accept for FE4" })).toHaveLength(4);
  },
};

/** From last semester: the feedback is still there to read, without their level or a way to answer. */
export const FromLastSemester: Story = {
  args: { work: { ...entry, level: null, feedback: { ...NO_FEEDBACK, agents: { words: "a", feedback: { accepted: true, notYet: false, level: 2, note: "Clear spec.", at: "2027-02-08T15:00:00.000Z", changed: false } } } } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Accepted as evidence for FE2")).toBeVisible();
    await expect(canvas.queryByText(/is at FE/)).toBeNull();
    await expect(canvas.queryByRole("button", { name: /^(Accept|Not yet|Take back|Write a note)/ })).toBeNull();
  },
};

const before = { text: "I reviewed Ben's pull request.", link: "https://example.com/quiet-rooms/pull/14" };
const now = { text: "I reviewed Ben's pull request. I caught that rooms closing at midnight showed as open.", link: "https://example.com/quiet-rooms/pull/14#discussion_r7" };
const answer = { accepted: false, notYet: false, level: null, note: "", at: "2027-02-08T15:00:00.000Z", changed: false };
const NOTE = "What did your review change? Link the comment.";
const sentAgain: ReviewedWork = {
  ...entry,
  claims: { ...entry.claims, collaboration: now },
  feedback: { ...NO_FEEDBACK, agents: { words: "a", feedback: { ...answer, accepted: true, level: 2, note: "Clear spec." } }, collaboration: { words: "c", feedback: { ...answer, notYet: true, note: NOTE, changed: true } } },
  rounds: { ...NO_ROUNDS, collaboration: [{ claim: before, accepted: false, notYet: true, level: null, note: NOTE, at: answer.at, resentAt: "2027-02-09T15:00:00.000Z" }] },
  checks: { collaboration: { theirs: false, state: "merged", reviewed: true, commented: true, isPrivate: false, closes: true } },
};
const marked = (element: HTMLElement) => [...element.querySelectorAll("ins")].map((one) => one.textContent);

/** They emptied a part that got "not yet" before it was due. There's nothing to accept, and the answer can still be taken back. */
export const TakesBackAnEmptyPart: Story = {
  args: { work: { ...entry, claims: { ...entry.claims, agents: { text: "", link: "" } }, feedback: { ...NO_FEEDBACK, agents: { words: "empty", feedback: { ...answer, notYet: true, note: "Say what you asked the agent." } } } } },
  play: async ({ canvasElement }) => {
    const post = spyOn(window, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    try {
      const group = within(within(canvasElement).getByRole("group", { name: "Feedback on Agents, Week 1" }));
      await expect(group.queryByRole("button", { name: /^Accept/ })).toBeNull();
      await userEvent.click(group.getByRole("button", { name: "Take back" }));
      await waitFor(() => expect(post).toHaveBeenCalledOnce());
      await expect(JSON.parse(post.mock.calls[0]![1]!.body as string)).toEqual({ part: "agents", says: "taken-back", seen: { words: "empty", at: answer.at, goesFor: 2 } });
    } finally {
      post.mockRestore();
    }
  },
};

/** A part that they sent again comes first: what's new, the note they got, what it said before, and a box for the next answer. */
export const SentAgain: Story = {
  args: { work: sentAgain },
  play: async ({ canvasElement }) => {
    const post = spyOn(window, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    try {
      const canvas = within(canvasElement);
      const card = canvas.getByRole("region", { name: "Collaboration changed after the note" });
      const part = within(card);
      await expect(part.getByText("Sent again on Tuesday, February 9. What's new is underlined.")).toBeVisible();
      await expect(marked(card)).toEqual(["New: I caught that rooms closing at midnight showed as open.", `New: ${now.link}`]);
      await expect(part.getByText(NOTE)).toBeVisible();
      await expect(part.getByText("The version before, from Thursday, February 4")).toBeVisible();
      await expect(part.getAllByText(before.text)).toHaveLength(2);
      // Everything else is under it, once.
      const rest = within(canvas.getByRole("region", { name: "The rest of the entry" }));
      await expect(comesFirst(card, rest.getByRole("heading", { name: "The rest of the entry" }))).toBe(true);
      await expect(rest.queryByRole("group", { name: /Collaboration/ })).toBeNull();
      await expect(rest.getByText("Accepted as evidence for FE2")).toBeVisible();
      await expect(canvas.queryByRole("heading", { name: "Their work" })).toBeNull();

      const group = within(part.getByRole("group", { name: "Feedback on Collaboration, Week 1" }));
      await expect(group.getByRole("button", { name: "Not yet" })).toBeDisabled();
      await userEvent.type(group.getByRole("textbox", { name: "A note for them" }), "You caught a real bug.");
      await expect(group.getByRole("button", { name: "Not yet" })).toBeEnabled();
      await userEvent.click(group.getByRole("button", { name: "Accept for FE2" }));
      await waitFor(() => expect(post).toHaveBeenCalledOnce());
      await expect(JSON.parse(post.mock.calls[0]![1]!.body as string)).toEqual({ part: "collaboration", says: "accepted", note: "You caught a real bug.", seen: { words: "c", at: answer.at, goesFor: 2 } });
    } finally {
      post.mockRestore();
    }
  },
};

/** Once it's answered, that part is in the entry with the others, and the keyboard goes there with it. */
export const AnswersWithTheKeyboard: Story = {
  args: { work: sentAgain },
  render: function Render(args) {
    const [work, setWork] = useState(args.work);
    useEffect(() => {
      routerMock.refresh.mockImplementation(() => setWork({ ...sentAgain, feedback: { ...sentAgain.feedback!, collaboration: { words: "c", feedback: { ...answer, accepted: true, level: 2 } } } }));
      return () => void routerMock.refresh.mockReset();
    }, []);
    return <WorkView {...args} work={work} />;
  },
  play: async ({ canvasElement }) => {
    const post = spyOn(window, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    try {
      const canvas = within(canvasElement);
      const group = () => canvas.getByRole("group", { name: "Feedback on Collaboration, Week 1" });
      // A note they've started on another part is still there after that.
      await userEvent.click(within(canvas.getByRole("group", { name: "Feedback on Execution, Week 1" })).getByRole("button", { name: "Write a note" }));
      await userEvent.type(canvas.getByRole("textbox", { name: "A note for them", description: /They read this on their advancement page/ }), "Link the test too.");
      within(group()).getByRole("button", { name: "Accept for FE2" }).focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(canvas.queryByRole("region", { name: /^Collaboration changed/ })).toBeNull());
      await waitFor(() => expect(group()).toHaveFocus());
      await expect(within(group()).getByText("Accepted as evidence for FE2")).toBeVisible();
      await expect(canvas.getByRole("textbox", { name: "A note for them" })).toHaveValue("Link the test too.");
    } finally {
      post.mockRestore();
    }
  },
};

export const SentAgainOnAPhone: Story = { args: { work: sentAgain }, globals: { viewport: { value: "mobile1" } } };

/** It was accepted, they changed it, and the answer is from before we kept the words. Then nothing is marked. */
export const ChangedAfterAccepting: Story = {
  args: { work: { ...sentAgain, feedback: { ...NO_FEEDBACK, collaboration: { words: "c", feedback: { ...answer, changed: true } } }, rounds: { ...NO_ROUNDS, collaboration: [{ claim: null, accepted: true, notYet: false, level: 2, note: "", at: answer.at, resentAt: null }] } } },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("region", { name: "Collaboration changed after the feedback" });
    await expect(within(card).getByText(/^Changed after the last answer\. It was accepted for FE2 before that\. The platform didn't keep what it said before/)).toBeVisible();
    await expect(marked(card)).toEqual([]);
    await expect(within(card).queryByText(/^The version before/)).toBeNull();
    // Nothing is open here, so a note alone is fine too.
    await expect(within(card).getByRole("button", { name: "Only save the note" })).toBeDisabled();
  },
};

/** Going on to the next fellow with a note that isn't saved asks first, and staying keeps the note. */
export const AsksBeforeTheNextOne: Story = {
  args: { work: entry },
  play: async ({ canvasElement }) => {
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    try {
      const canvas = within(canvasElement);
      await userEvent.click(within(canvas.getByRole("group", { name: "Feedback on Agents, Week 1" })).getByRole("button", { name: "Write a note" }));
      await userEvent.type(canvas.getByLabelText("A note for them"), "Link the review too.");
      await userEvent.click(canvas.getAllByRole("link", { name: "Next: Theo Brandt" })[0]!);
      await expect(ask).toHaveBeenCalledTimes(1);
      await expect(canvas.getByLabelText("A note for them")).toHaveValue("Link the review too.");
      await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    } finally {
      ask.mockRestore();
    }
  },
};

/** For the fellow who wrote it: no other fellows, and nothing to answer. */
export const TheirOwn: Story = {
  args: { work: { ...entry, own: true, previous: null, next: null, feedback: null }, back: { href: "/homework/week/1", text: "Week 1" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};
