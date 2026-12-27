import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, spyOn, userEvent, waitFor, within } from "storybook/test";

import { DesignAnswerEditor, DesignAnswerView } from "@/components/homework/design-answers";
import type { DesignAnswer } from "@/lib/homework/design-answers";
import type { TableChange } from "@/lib/homework/table-changes";
import { drawsInTurn } from "@/lib/stories/replies";

const onChange = fn<(answers: DesignAnswer[]) => void>();
const answer: DesignAnswer = {
  title: "The vet's cards",
  diagram: {
    nodes: [
      { id: "people", position: { x: 0, y: 0 }, data: { label: "people", kind: "table", columns: ["id", "name", "phone"] } },
      { id: "pets", position: { x: 260, y: 0 }, data: { label: "pets", kind: "table", columns: ["id", "name"] } },
    ],
    edges: [{ id: "pets-to-people", source: "pets", target: "people", label: "belongs to" }],
  },
  explanation: "A pet points at its person, so the number to call is one step away.",
};

const meta = {
  title: "Homework/DesignAnswer",
  component: DesignAnswerEditor,
  args: { initial: [], kinds: ["table"], onChange },
  beforeEach: () => {
    onChange.mockReset();
  },
} satisfies Meta<typeof DesignAnswerEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  parameters: { about: "Nothing drawn yet. Give it a title, and add a table under Palette." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByLabelText("Title"), "Cards");
    await userEvent.type(canvas.getByLabelText("Name"), "pets");
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    // The drawing and the words are saved together, whichever changed last.
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject([{ title: "Cards", diagram: { nodes: [{ id: "pets" }] } }]));
  },
};

export const TwoDiagrams: Story = {
  parameters: { about: "One drawing. Press Add another diagram for the next one, up to five. Each has its own tab." },
  args: { initial: [answer] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Add another diagram" }));
    // The new one opens.
    await expect(canvas.getByRole("tab", { name: /^Diagram 2/ })).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getAllByLabelText("Title").filter((box) => box.checkVisibility())).toHaveLength(1);
    await userEvent.keyboard("{Tab}");
    canvas.getByRole("tab", { name: /^Diagram 2/ }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title}` })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect(onChange.mock.lastCall![0]).toHaveLength(2);
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 2" }));
    await expect(onChange.mock.lastCall![0]).toEqual([answer]);
  },
};

const KEY = "ctp-drawing-chat:me:story";
const addTable = (table: string, columns: string[]): TableChange => ({ do: "add_table", table, columns, to: "", label: "", from_column: "", to_column: "" });
const said = (table: string, state: "used" | "undone") => ({ text: `a ${table} table`, state, answer: { changes: [addTable(table, ["id", "name"])], leftOut: false } });
const keptTexts = () => (JSON.parse(localStorage.getItem(KEY) ?? "[]") as { text: string }[][]).map((chat) => chat.map(({ text }) => text));

/** The chat about each drawing is still there after a reload or a new sign-in, until they clear it. */
export const KeepsTheChats: Story = {
  parameters: { about: "Each drawing has its own chat, still there from before. Type anything and press Draw it: the replies are written already, a visits table and then a vets table." },
  args: { initial: [answer, { ...answer, title: "Another way" }], chatKey: KEY, onDescribe: drawsInTurn([[addTable("visits", ["id", "pet_id"])], [addTable("vets", ["id", "name"])]]) },
  beforeEach: () => {
    localStorage.setItem(KEY, JSON.stringify([[said("pets", "used")], [said("vets", "undone")]]));
    return () => localStorage.removeItem(KEY);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("a pets table")).toBeVisible();
    await userEvent.click(canvas.getByRole("tab", { name: "Diagram 2: Another way" }));
    const second = within(canvas.getByRole("tabpanel", { name: "Diagram 2: Another way" }));
    await expect(await second.findByText("a vets table")).toBeVisible();
    await userEvent.type(second.getByLabelText("What to draw"), "a visits table{Enter}");
    await waitFor(() => expect(keptTexts()).toEqual([["a pets table"], ["a vets table", "a visits table"]]));

    // Without the first drawing, the other one is the first, and its chat goes along.
    await userEvent.click(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title}` }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await waitFor(() => expect(keptTexts()).toEqual([["a vets table", "a visits table"]]));
    await expect(canvas.getByText("a vets table")).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Clear this chat" }));
    const dialog = within(await within(document.body).findByRole("dialog"));
    // It fades in.
    await waitFor(() => expect(dialog.getByText(/Your drawing stays/)).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Clear it" }));
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    await expect(canvas.queryByText("a vets table")).toBeNull();
  },
};

/** A browser that keeps nothing says so, and the chat still works. */
export const BrowserRefuses: Story = {
  tags: ["!design-system"],
  args: { ...KeepsTheChats.args, initial: [answer] },
  beforeEach: () => {
    spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/This chat is only in this browser/)).toBeVisible();
    await userEvent.type(canvas.getByLabelText("What to draw"), "a visits table{Enter}");
    await expect(await canvas.findByText(/This chat goes when you leave the page/)).toBeVisible();
    await expect(canvas.getByText("a visits table")).toBeVisible();
  },
};

export const ToRead: Story = {
  parameters: { about: "What a TA sees. Nothing in it can be changed." },
  render: () => <DesignAnswerView answers={[answer]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("pets to people: belongs to")).toBeInTheDocument();
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));
  },
};
