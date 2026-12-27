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
  args: { initial: [], type: "tables", onChange },
  beforeEach: () => {
    onChange.mockReset();
  },
} satisfies Meta<typeof DesignAnswerEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

async function add(canvas: ReturnType<typeof within>, type: RegExp) {
  await userEvent.click(canvas.getByRole("button", { name: "Add another diagram" }));
  await userEvent.click(await within(document.body).findByRole("menuitem", { name: type }));
}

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
  parameters: { about: "One drawing. Press Add another diagram and pick Tables or System for the next one, up to five. Each has its own tab." },
  args: { initial: [answer] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await add(canvas, /^System/);
    // The new one opens.
    await expect(await canvas.findByRole("tab", { name: /^Diagram 2/ })).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getAllByLabelText("Title").filter((box) => box.checkVisibility())).toHaveLength(1);
    await userEvent.keyboard("{Tab}");
    canvas.getByRole("tab", { name: /^Diagram 2/ }).focus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title} (Tables)` })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect(onChange.mock.lastCall![0].map(({ diagram }) => diagram.type)).toEqual(["tables", "system"]);
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 2" }));
    await expect(onChange.mock.lastCall![0]).toEqual([{ ...answer, diagram: { ...answer.diagram, type: "tables" } }]);
  },
};

/** Any exercise can have both types. The pieces under Palette go by the diagram, and an empty one can still change. */
export const PickingAType: Story = {
  tags: ["!design-system"],
  parameters: { about: "A diagram without anything in it can still become the other type. After that, Add another diagram has both." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Add a table")).toBeVisible();
    await userEvent.click(canvas.getByRole("combobox", { name: "Type" }));
    await userEvent.click(await within(document.body).findByRole("option", { name: "System" }));
    await expect(onChange.mock.lastCall![0]).toMatchObject([{ diagram: { type: "system", nodes: [] } }]);
    // The list is closed for good a moment later.
    await waitFor(() => expect(getComputedStyle(document.body).pointerEvents).not.toBe("none"));
    await userEvent.type(await canvas.findByRole("textbox", { name: "Name" }), "photo box");
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(onChange.mock.lastCall![0]).toMatchObject([{ diagram: { type: "system", nodes: [{ data: { kind: "box" } }] } }]));
    // With something in it, the type stays.
    await expect(canvas.queryByRole("combobox", { name: "Type" })).toBeNull();
    await expect(canvas.getByText("System")).toBeVisible();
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
    await userEvent.click(canvas.getByRole("tab", { name: /^Diagram 2: Another way/ }));
    const second = within(canvas.getByRole("tabpanel", { name: /^Diagram 2: Another way/ }));
    await expect(await second.findByText("a vets table")).toBeVisible();
    await userEvent.type(second.getByLabelText("What to draw"), "a visits table{Enter}");
    await waitFor(() => expect(keptTexts()).toEqual([["a pets table"], ["a vets table", "a visits table"]]));

    // Without the first drawing, the other one is the first, and its chat goes along.
    await userEvent.click(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title} (Tables)` }));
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
  render: () => <DesignAnswerView answers={[{ ...answer, diagram: { ...answer.diagram, type: "tables" } }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("pets to people: belongs to")).toBeInTheDocument();
    await expect(canvas.getByText("Tables")).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));
  },
};
