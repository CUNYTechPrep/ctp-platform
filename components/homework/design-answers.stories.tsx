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
  parameters: { about: "One drawing. Press Add another diagram and pick Database or System for the next one, up to five. Each has its own tab." },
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
    await expect(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title} (Database)` })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    await expect(onChange.mock.lastCall![0].map(({ diagram }) => diagram.type)).toEqual(["tables", "system"]);
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 2" }));
    await expect(onChange.mock.lastCall![0]).toEqual([{ ...answer, diagram: { ...answer.diagram, type: "tables" } }]);
  },
};

/** One press takes a whole diagram away, so one press brings it back: where it was, with its title, drawing, words and chat. */
export const PuttingBack: Story = {
  parameters: { about: "Press Remove on the first diagram, and then Undo." },
  args: { initial: [answer, { ...answer, title: "Another way" }], chatKey: "ctp-drawing-chat:me:undo", onDescribe: drawsInTurn([]) },
  beforeEach: () => {
    localStorage.setItem("ctp-drawing-chat:me:undo", JSON.stringify([[said("pets", "used")], [said("vets", "undone")]]));
    return () => localStorage.removeItem("ctp-drawing-chat:me:undo");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("a pets table")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove diagram 1" }));
    await expect(onChange.mock.lastCall![0].map(({ title }) => title)).toEqual(["Another way"]);
    const undo = canvas.getByRole("button", { name: "Undo removing the diagram" });
    await expect(undo.closest("[role=status]")).toHaveTextContent("Removed.");
    // What they do with the other one meanwhile stays.
    await userEvent.type(canvas.getByLabelText("Title"), "!");
    await userEvent.click(undo);
    await expect(onChange.mock.lastCall![0]).toEqual([{ ...answer, diagram: { ...answer.diagram, type: "tables" } }, expect.objectContaining({ title: "Another way!" })]);
    await expect(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title} (Database)` })).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByText("The diagram is back.")).toHaveRole("status");
    await expect(canvas.queryByRole("button", { name: /^Undo removing/ })).toBeNull();
    await expect(document.activeElement).toContainElement(canvas.getByRole("tablist", { name: "Your diagrams" }));
    await expect(await canvas.findByText("a pets table")).toBeVisible();
    await waitFor(() => expect(JSON.parse(localStorage.getItem("ctp-drawing-chat:me:undo")!)).toMatchObject([[{ text: "a pets table" }], [{ text: "a vets table" }]]));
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

const photo: DesignAnswer = {
  title: "Uploading a photo",
  diagram: {
    type: "sequence",
    nodes: ["Visitor", "Server", "Photo storage"].map((label) => ({ id: label, position: { x: 0, y: 0 }, data: { label, kind: "box" as const } })),
    edges: [
      { id: "1", source: "Visitor", target: "Server", label: "sends a photo" },
      { id: "2", source: "Server", target: "Server", label: "shrinks it" },
      { id: "3", source: "Server", target: "Photo storage", label: "saves both sizes" },
      { id: "4", source: "Server", target: "Visitor", label: "a link to the photo", reply: true },
    ],
  },
  explanation: "The visitor waits for the link, so a big photo makes them wait longer.",
};
const stepsOf = (canvas: ReturnType<typeof within>) => within(canvas.getByRole("list", { name: /^What happens, in order\. / })).getAllByRole("listitem").map((step) => step.textContent);
const pickFrom = async (box: HTMLElement, name: string) => {
  await userEvent.click(box);
  await userEvent.click(await within(document.body).findByRole("option", { name }));
  // The list is closed for good a moment later.
  await waitFor(() => expect(getComputedStyle(document.body).pointerEvents).not.toBe("none"));
};

export const ASequence: Story = {
  parameters: { about: "A sequence: who takes part is across the top, and what happens first is at the top. Click an arrow to change it, or use the arrow buttons in the list to change the order. A dashed arrow is a reply." },
  args: { type: "sequence", initial: [photo] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(stepsOf(canvas)).toEqual(["1. Visitor to Server, “sends a photo”", "2. Server to itself, “shrinks it”", "3. Server to Photo storage, “saves both sizes”", "4. Server to Visitor, a reply, “a link to the photo”"]);
    // The button keeps the focus, so pressing it again moves the same one on.
    canvas.getByRole("button", { name: "Move arrow 4 up" }).focus();
    await userEvent.keyboard("{Enter}{Enter}");
    await expect(canvas.getByRole("button", { name: "Move arrow 2 up" })).toHaveFocus();
    await expect(onChange.mock.lastCall![0][0]!.diagram.edges.map(({ id }) => id)).toEqual(["1", "4", "2", "3"]);
    await userEvent.keyboard("{Enter}");
    // It's the first one now, so there's only down left.
    await expect(canvas.getByRole("button", { name: "Move arrow 1 down" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Move Photo storage to the left" }));
    await expect(onChange.mock.lastCall![0][0]!.diagram.nodes.map(({ id }) => id)).toEqual(["Visitor", "Photo storage", "Server"]);
  },
};

/** From an empty one, with only the forms. */
export const DrawingASequence: Story = {
  tags: ["!design-system"],
  args: { type: "sequence" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByRole("textbox", { name: "A person, a page, a server…" });
    await userEvent.type(name, "Visitor{Enter}Server{Enter}server{Enter}");
    await expect(canvas.getByRole("alert")).toHaveTextContent("There's already one called server.");
    const add = within(canvas.getByRole("form", { name: /^Add what happens next/ }));
    await expect(add.getByRole("button", { name: "Add arrow" })).toBeDisabled();
    await pickFrom(add.getByRole("combobox", { name: "From" }), "Visitor");
    await pickFrom(add.getByRole("combobox", { name: "To" }), "Server");
    await userEvent.type(add.getByRole("textbox", { name: "What it says (optional)" }), "sends a photo{Enter}");
    await expect(stepsOf(canvas)).toEqual(["1. Visitor to Server, “sends a photo”"]);
    await userEvent.click(canvas.getByRole("button", { name: "Change arrow 1" }));
    const change = within(await canvas.findByRole("form", { name: /^Change arrow 1/ }));
    await pickFrom(change.getByRole("combobox", { name: "To" }), "Visitor");
    await userEvent.click(change.getByRole("checkbox", { name: "It's a reply (dashed)" }));
    // Going on to something else keeps it.
    await userEvent.click(canvas.getByRole("button", { name: "Change Server" }));
    await expect(stepsOf(canvas)).toEqual(["1. Visitor to itself, a reply, “sends a photo”"]);
    const rename = canvas.getByRole("textbox", { name: "Name" });
    await expect(rename).toHaveFocus();
    await userEvent.clear(rename);
    await userEvent.type(rename, "API{Enter}");
    await expect(canvas.getByRole("button", { name: "Change API" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Visitor" }));
    await expect(onChange.mock.lastCall![0]).toMatchObject([{ diagram: { type: "sequence", nodes: [{ data: { label: "API" } }], edges: [] } }]);
  },
};

const sequenceStep = (change: Partial<TableChange> & Pick<TableChange, "do" | "table" | "to">): TableChange => ({ columns: [], label: "", from_column: "", to_column: "", ...change });

/** Someone who goes takes their arrows along, and Undo brings all of it back in the same order. */
export const PuttingBackInASequence: Story = {
  tags: ["!design-system"],
  args: { type: "sequence", initial: [photo] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const before = stepsOf(canvas);
    await userEvent.click(canvas.getByRole("button", { name: "Remove Server" }));
    await expect(canvas.queryByRole("list", { name: /^What happens, in order/ })).toBeNull();
    const undo = canvas.getByRole("button", { name: "Undo" });
    await expect(undo.closest("[role=status]")).toHaveTextContent("Removed Server, and its arrows.");
    await userEvent.click(undo);
    await expect(stepsOf(canvas)).toEqual(before);
    await expect(onChange.mock.lastCall![0][0]!.diagram).toEqual(photo.diagram);
    await expect(document.activeElement).toContainElement(canvas.getByRole("list", { name: /^Who takes part/ }));
    // After another change it's gone, because it would take that back too.
    await userEvent.click(canvas.getByRole("button", { name: "Remove arrow 2" }));
    await userEvent.click(canvas.getByRole("button", { name: "Move arrow 2 up" }));
    await expect(canvas.queryByRole("button", { name: "Undo" })).toBeNull();
  },
};

/** Undo is still there when they go to the chat. The list isn't, so the drawing gets the focus. */
export const PuttingBackFromTheChat: Story = {
  tags: ["!design-system"],
  args: { type: "sequence", initial: [photo], onDescribe: drawsInTurn([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("tab", { name: "Palette" }));
    await userEvent.click(canvas.getByRole("button", { name: "Remove Server" }));
    await userEvent.click(canvas.getByRole("tab", { name: "Chat" }));
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(onChange.mock.lastCall![0][0]!.diagram).toEqual(photo.diagram);
    await expect(document.activeElement).toHaveAttribute("role", "group");
    await expect(document.activeElement).toBeVisible();
  },
};

/** Saying it in the chat, and taking it back. */
export const ASequenceByChat: Story = {
  tags: ["!design-system"],
  args: { type: "sequence", initial: [photo], onDescribe: drawsInTurn([[sequenceStep({ do: "add_arrow", table: "Server", to: "Server", label: "checks the size", number: 2 }), sequenceStep({ do: "remove_arrow", table: "Server", to: "Photo storage", number: 4 })]]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/The visitor sends a photo to the server\./i)).toBeVisible();
    await userEvent.type(canvas.getByRole("textbox", { name: "What to draw" }), "before arrow 2 the server checks the size, and remove arrow 3{Enter}");
    await expect(await canvas.findByText("Add an arrow from Server to itself, as number 2: “checks the size”")).toBeVisible();
    await expect(canvas.getByRole("group", { name: "How it would look" })).toHaveTextContent("2. Server to itself: checks the size");
    await userEvent.click(canvas.getByRole("button", { name: "Use this" }));
    await expect(onChange.mock.lastCall![0][0]!.diagram).toMatchObject({ type: "sequence", edges: [{ label: "sends a photo" }, { label: "checks the size" }, { label: "shrinks it" }, { reply: true }] });
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(onChange.mock.lastCall![0][0]!.diagram.edges).toEqual(photo.diagram.edges);
  },
};

/** The way a TA reads it. */
export const ASequenceToRead: Story = {
  tags: ["!design-system"],
  render: () => <DesignAnswerView answers={[photo]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("group", { name: photo.title })).toHaveTextContent("Taking part, from left to right: Visitor, Server, Photo storage.");
    await userEvent.click(canvas.getByRole("button", { name: `See it bigger: ${photo.title}` }));
    const dialog = await within(document.body).findByRole("dialog");
    await expect(dialog).toHaveTextContent("4. Server to Visitor, a reply: a link to the photo");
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
    await userEvent.click(canvas.getByRole("tab", { name: `Diagram 1: ${answer.title} (Database)` }));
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
    await expect(canvas.getByText("Database")).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelectorAll(".react-flow__edge-path")).toHaveLength(1));
  },
};
