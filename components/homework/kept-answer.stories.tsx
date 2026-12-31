import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { KeptAnswer } from "@/components/homework/kept-answer";
import { TurnInButton, TurnInFrame } from "@/components/homework/turn-in";
import { SAMPLE_TESTS } from "@/lib/runner/sample";
import type { Send } from "@/lib/homework/draft-saver";
import { copiesOf, workKey, writeWork, type KeptWork } from "@/lib/homework/kept-work";

const send = fn<Send>();
const KEY = workKey("me", "item");
const [FIRST, LATER] = ["2027-02-01T12:00:00.000Z", "2027-02-01T12:30:00.000Z"];
const MINE = "The desk gets a note, and calls the next person.";
// Yesterday, because a copy goes after a month.
const at = new Date(Date.now() - 86_400_000).toISOString();
const unsaved: KeptWork = { patch: { body: MINE }, expectedUpdatedAt: FIRST, name: "before", tries: 2, sent: false, at };
const keep = (...works: Partial<KeptWork>[]) => () => (works.length > 0 ? works : [{}]).forEach((work, index) => localStorage.setItem(`${KEY}:${index}`, writeWork({ ...unsaved, ...work })));
const inBrowser = () => copiesOf(localStorage, "me", "item");
const clear = () => inBrowser().forEach(({ key }) => localStorage.removeItem(key));

const meta = {
  title: "Homework/KeptAnswer",
  component: KeptAnswer,
  args: {
    title: "Holding a library book",
    itemId: "item",
    versionId: "v1",
    userId: "me",
    updatedAt: FIRST,
    saveId: "other.1",
    mode: "work",
    code: null,
    drawing: null,
    body: "The desk gets a note.",
    maxLength: 50_000,
    entry: null,
    interview: null,
    hints: null,
    toClaude: false,
    turnIn: { turnedIn: null, due: "Friday, February 5 at 3:00 PM", pastDue: false, tick: false, excuse: null },
    send,
  },
  beforeEach: () => {
    clear();
    send.mockReset();
    send.mockResolvedValue({ updatedAt: LATER });
    return clear;
  },
} satisfies Meta<typeof KeptAnswer>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It's back in the box, it gets saved, and then this browser lets go of it. */
export const PutBack: Story = {
  beforeEach: keep(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByLabelText("Your answer")).toHaveValue(MINE));
    await expect(canvas.getByText(/hadn't been saved, so we put it back/)).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("Saved"));
    await expect(send).toHaveBeenCalledExactlyOnceWith({ body: MINE, expectedUpdatedAt: FIRST, saveId: "before.3" });
    await expect(inBrowser()).toEqual([]);
  },
};

/** The tab closed before the answer came, and the save got through. There's nothing to say. */
export const SavedAfterAll: Story = {
  args: { body: MINE, updatedAt: LATER, saveId: "before.2" },
  beforeEach: keep({ sent: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(inBrowser()).toEqual([]));
    await expect(canvas.queryByText(/put it back/)).toBeNull();
    await expect(send).not.toHaveBeenCalled();
  },
};

/** They worked somewhere else since, so they see both and pick this one. */
export const ChooseThisBrowser: Story = {
  args: { body: "I started over at the library.", updatedAt: LATER },
  beforeEach: keep(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Which one do you want to keep?")).toBeVisible();
    await expect(canvas.getByText(MINE)).toBeVisible();
    await expect(canvas.getByText("I started over at the library.")).toBeVisible();
    // Both say when they're from.
    await expect(canvas.getByText(/^What's in this browser, from \w+/)).toBeVisible();
    await expect(canvas.getByText("What's saved on CTP, from Monday, February 1 at 7:30 AM")).toBeVisible();
    await expect(send).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Keep the one in this browser" }));
    await expect(canvas.getByLabelText("Your answer")).toHaveValue(MINE);
    await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ body: MINE, expectedUpdatedAt: LATER })));
  },
};

export const ChooseTheSavedOne: Story = {
  ...ChooseThisBrowser,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Keep the one on CTP" }));
    await expect(canvas.getByLabelText("Your answer")).toHaveValue("I started over at the library.");
    await expect(inBrowser()).toEqual([]);
    await expect(send).not.toHaveBeenCalled();
  },
};

/** Two tabs couldn't save, so there are two copies next to the one on CTP. */
export const ChooseFromTwoTabs: Story = {
  args: ChooseThisBrowser.args,
  beforeEach: keep({}, { patch: { body: "A sign says who has it." }, name: "other-tab", at: new Date(Date.parse(at) + 60_000).toISOString() }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/2 copies of your work/)).toBeVisible();
    await expect(canvas.getByText("A sign says who has it.")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Keep copy 2" }));
    await expect(canvas.getByLabelText("Your answer")).toHaveValue(MINE);
    await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ body: MINE, expectedUpdatedAt: LATER })));
    await waitFor(() => expect(inBrowser()).toEqual([]));
  },
};

/** They wrote in both languages, and every box says which one it is. */
export const ChooseCode: Story = {
  args: { updatedAt: LATER, code: { drafts: { typescript: "// on CTP", python: "# on CTP" }, tests: SAMPLE_TESTS, language: "typescript", testsFolded: false } },
  beforeEach: keep({ patch: { language: "python", code: { typescript: "// mine", python: "# mine" } } }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const text of ["// mine", "# mine", "// on CTP", "# on CTP"]) await expect(await canvas.findByText(text)).toBeVisible();
    await expect(canvas.getAllByText("Python")).toHaveLength(2);
  },
};

/** The problem is only in Python now. Their TypeScript is saved with the rest, and the box shows the Python. */
export const PutBackInAnotherLanguage: Story = {
  args: { code: { drafts: { typescript: "", python: "# on CTP" }, languages: ["python"], tests: SAMPLE_TESTS, language: "python", testsFolded: false } },
  beforeEach: keep({ patch: { language: "typescript", code: { typescript: "// mine" } } }),
  tags: ["!design-system"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("# on CTP")).toBeVisible();
    await waitFor(() => expect(send).toHaveBeenCalledExactlyOnceWith({ code: { typescript: "// mine" }, expectedUpdatedAt: FIRST, saveId: "before.3" }));
  },
};

/** It closed before the work was saved, so it can only be read. */
export const TooLate: Story = {
  args: { mode: "closed", turnIn: { turnedIn: "Thursday, February 4 at 8:12 PM", due: "Friday, February 5 at 3:00 PM", pastDue: true, tick: false, excuse: null } },
  beforeEach: keep(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText("What's in this browser"));
    await expect(canvas.getByText(MINE)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Delete it from this browser" }));
    await expect(inBrowser()).toEqual([]);
  },
};

/** Saving stops working while they type. The page says where the work is, and leaving doesn't ask. */
export const CannotSave: Story = {
  play: async ({ canvasElement }) => {
    send.mockResolvedValue(null);
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Your answer"), " Then?");
    await waitFor(() => expect(canvas.getByTestId("save-note")).toHaveTextContent("your work is kept in this browser"), { timeout: 4_000 });
    await expect(inBrowser()[0]!.work.patch.body).toContain("Then?");
  },
};

/** Until they pick one, there's nothing for the bar to turn in. The page's title stays above the question. */
export const NothingToTurnInYet: Story = {
  tags: ["!design-system"],
  args: { ...ChooseThisBrowser.args, heading: <h1>Holding a library book</h1>, beside: <p>A book comes back late.</p> },
  render: (args) => (
    <TurnInFrame view={args.turnIn}>
      <TurnInButton />
      <KeptAnswer {...args} />
    </TurnInFrame>
  ),
  beforeEach: keep(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const question = await canvas.findByText("Which one do you want to keep?");
    await expect(canvas.getByRole("button", { name: "Turn it in" })).toBeDisabled();
    await expect(canvas.getByRole("heading", { level: 1 }).getBoundingClientRect().bottom).toBeLessThanOrEqual(question.getBoundingClientRect().top);
    await userEvent.click(canvas.getByRole("button", { name: "Keep the one on CTP" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Turn it in" })).toBeEnabled());
    await expect(canvas.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  },
};
